import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Banner, Button, Select, Switch, Table, Tag } from '@douyinfe/semi-ui';
import { Field, Kv, PageCard, Panel, TwoCol } from '@/ui/widgets';
import { Sparkline, type Series } from '@/ui/charts';
import { TAG_COLOR, maxWidth, type Tone } from '@/ui/tokens';
import { ubus } from '@/services/deviceUbus';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { engineeringError } from './engineering';
import {
  CAPTURE_SECONDS, CHANNELS, COUNTER_KINDS, EVENT_KINDS, clock, counterDelta, eventText, eventTone, hasLinkLoss,
  rateText, saveCapture, type Capture, type CaptureStatus, type ThroughputSample, type TraceEvent,
} from './capture';

const RAT_TONE: Record<ThroughputSample['rat'], Tone> = { NR: 'down', LTE: 'up' };
const problems: Record<string, string> = { ril_init: '采集进程连不上基带接口。', subscription: '基带没有接受任何事件订阅。' };
const percentText = (v: number) => `${Math.round(v)}%`;
const tag = (e: TraceEvent) => <Tag size="small" color={TAG_COLOR[eventTone(e)]}>{EVENT_KINDS[e.type]?.label ?? e.type}</Tag>;

function rateSeries(samples: ThroughputSample[], pick: (s: ThroughputSample) => number | null, label: string,
  format: (v: number) => string): Series[] {
  return (['NR', 'LTE'] as const).flatMap((rat) => {
    const values = samples.filter((s) => s.rat === rat).map(pick).filter((v): v is number => v != null);
    return values.length ? [{ label: `${rat} ${label}`, values, tone: RAT_TONE[rat], dashed: rat === 'LTE', format }] : [];
  });
}

function summary(samples: ThroughputSample[]) {
  return (['NR', 'LTE'] as const).flatMap((rat) => {
    const own = samples.filter((s) => s.rat === rat);
    if (!own.length) return [];
    const avg = (pick: (s: ThroughputSample) => number | null) => {
      const values = own.map(pick).filter((v): v is number => v != null);
      return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
    };
    const peak = (pick: (s: ThroughputSample) => number) => Math.max(...own.map(pick));
    const last = own[own.length - 1];
    const dlBler = avg((s) => s.dl_bler), ulBler = avg((s) => s.ul_bler);
    return [
      { label: `${rat} 下行 峰值 / 平均`, value: `${rateText(peak((s) => s.dl))} / ${rateText(avg((s) => s.dl) ?? 0)}` },
      { label: `${rat} 上行 峰值 / 平均`, value: `${rateText(peak((s) => s.ul))} / ${rateText(avg((s) => s.ul) ?? 0)}` },
      { label: `${rat} 平均 BLER 下 / 上`, value: `${dlBler == null ? '—' : percentText(dlBler)} / ${ulBler == null ? '—' : percentText(ulBler)}` },
      { label: `${rat} 调度计数 下 / 上`, value: `${last.dl_grant} / ${last.ul_grant}` },
    ];
  });
}

export function EventCapture() {
  const [status, setStatus] = useState<CaptureStatus | null>(null);
  const [seconds, setSeconds] = useState(120);
  const [busy, setBusy] = useState<'' | 'start' | 'stop'>('');
  const [problem, setProblem] = useState('');
  const [kind, setKind] = useState('');
  const [showSignal, setShowSignal] = useState(false);
  // procd starts the trace asynchronously; until it writes its first snapshot the file still holds the previous run.
  const [stale, setStale] = useState<number | null>(null);
  const reading = useRef(false);
  const compact = useMediaQuery(maxWidth('xs'));

  const refresh = useCallback(async () => {
    if (reading.current) return;
    reading.current = true;
    try {
      const next = await ubus<CaptureStatus>('dlink-cellular', 'capture_status');
      if (next.ok !== true) throw new Error(next.error || 'unsupported');
      setStatus(next);
      setStale((last) => last != null && next.running === true && next.capture?.started === last ? last : null);
    } catch (err) { setProblem(engineeringError(err)); }
    finally { reading.current = false; }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);

  const running = status?.running === true;
  const starting = stale != null;
  const capture: Capture | null = starting ? null : status?.capture ?? null;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => void refresh(), 2000);
    return () => window.clearInterval(id);
  }, [running, refresh]);

  const start = async () => {
    setBusy('start'); setProblem('');
    try {
      const result = await ubus<{ ok?: boolean; error?: string }>('dlink-cellular', 'capture_start', { seconds, confirm: true });
      if (result.ok !== true) throw new Error(result.error || 'capture_start');
      setStale(status?.capture?.started ?? 0);
      await refresh();
    } catch (err) { setProblem(engineeringError(err)); }
    finally { setBusy(''); }
  };
  const stop = async () => {
    setBusy('stop'); setProblem('');
    try {
      const result = await ubus<{ ok?: boolean; error?: string }>('dlink-cellular', 'capture_stop');
      if (result.ok !== true) throw new Error(result.error || 'capture_stop');
    } catch (err) { setProblem(engineeringError(err)); }
    finally { await refresh(); setBusy(''); }
  };

  const events = capture?.events ?? [];
  const visible = useMemo(() => events
    .map((event, index) => ({ ...event, key: index }))
    .filter((e) => (kind ? e.type === kind : showSignal || e.type !== 'signal'))
    .reverse(), [events, kind, showSignal]);
  const counts = useMemo(() => events.reduce<Record<string, number>>((all, e) => {
    all[e.type] = (all[e.type] ?? 0) + 1; return all;
  }, {}), [events]);
  const samples = capture?.series ?? [];
  const subscribed = Object.entries(capture?.channels ?? {}).filter(([, on]) => on).map(([key]) => CHANNELS[key] ?? key);
  const missing = Object.entries(capture?.channels ?? {}).filter(([, on]) => !on).map(([key]) => CHANNELS[key] ?? key);
  const counters = capture?.counters;
  // Browser and router clocks can disagree; hide progress rather than show a nonsense value.
  const elapsed = capture && running ? Math.floor(Date.now() / 1000) - capture.started : -1;
  const progress = capture && elapsed >= 0 && elapsed <= capture.seconds + 30
    ? `已采集 ${Math.min(elapsed, capture.seconds)} / ${capture.seconds} 秒` : '';

  const state = starting ? { label: '正在启动', tone: 'warning' as Tone }
    : running ? { label: '采集中', tone: 'warning' as Tone }
    : capture ? { label: '已结束', tone: 'success' as Tone } : { label: '未采集', tone: 'neutral' as Tone };

  return <>
    <PageCard title="抓取任务" hint="订阅基带 RIL 通知，只读，不改任何配置"
      extra={<Tag color={TAG_COLOR[state.tone]}>{state.label}</Tag>}>
      <div className="engineering-scan-form">
        <Field label="采集时长">
          <Select aria-label="采集时长" value={seconds} disabled={running || starting}
            optionList={CAPTURE_SECONDS.map((o) => ({ ...o }))} onChange={(v) => setSeconds(Number(v))} />
        </Field>
        <Button theme="solid" loading={busy === 'start'} disabled={!status?.ok || running || starting || !!busy}
          onClick={() => void start()}>开始抓取</Button>
        {(running || starting) && <Button loading={busy === 'stop'} disabled={!!busy} onClick={() => void stop()}>停止</Button>}
        <Button disabled={!capture} onClick={() => capture && saveCapture(capture)}>导出 JSON</Button>
      </div>
      {problem && <Banner type="warning" closeIcon={null} description={problem} />}
      {capture?.error && <Banner type="danger" closeIcon={null} description={problems[capture.error] || `采集出错：${capture.error}`} />}
      <p className="engineering-muted capture-status" role="status">
        {starting ? '正在启动采集进程…'
          : capture ? [
            `${clock(capture.started)}${capture.ended ? ` → ${clock(capture.ended)}` : ''}`,
            progress,
            `收到 ${capture.total} 条事件${capture.dropped ? `（较早的 ${capture.dropped} 条已滚动淘汰）` : ''}`,
            samples.length ? `${samples.length} 个吞吐采样` : '',
          ].filter(Boolean).join(' · ')
          : '尚未抓取。数据只保存在路由器内存，开始新一轮会替换上一轮。'}
      </p>
      {!!subscribed.length && <div className="capture-channels" aria-label="已订阅通道">
        {subscribed.map((name) => <Tag key={name} size="small" color={TAG_COLOR.accent}>{name}</Tag>)}
        {missing.map((name) => <Tag key={name} size="small" color={TAG_COLOR.neutral}>{name} 未订阅</Tag>)}
      </div>}
    </PageCard>

    {capture && <>
      <TwoCol>
        <PageCard title="MAC 层吞吐" hint="基带每秒上报，含重传与开销，不等于应用层速率">
          {samples.length ? <div className="capture-charts">
            <Panel title="下行速率"><Sparkline height={88} series={rateSeries(samples, (s) => s.dl, '下行', rateText)} format={rateText} /></Panel>
            <Panel title="上行速率"><Sparkline height={88} series={rateSeries(samples, (s) => s.ul, '上行', rateText)} format={rateText} /></Panel>
            <Panel title="下行 BLER"><Sparkline height={88} minRange={10} format={percentText}
              series={rateSeries(samples, (s) => s.dl_bler, '下行', percentText)} empty="基带未给出有效误块率" /></Panel>
            <Panel title="上行 BLER"><Sparkline height={88} minRange={10} format={percentText}
              series={rateSeries(samples, (s) => s.ul_bler, '上行', percentText)} empty="基带未给出有效误块率" /></Panel>
            <div className="capture-summary"><Kv dense items={summary(samples)} /></div>
          </div> : <p className="engineering-muted">
            {capture.channels?.throughput === false ? '基带未接受吞吐上报订阅。' : running ? '等待吞吐上报，有数据传输时基带才会上报。' : '这轮没有收到吞吐上报。'}
          </p>}
        </PageCard>
        <PageCard title="接入与切换计数" hint="本轮采集期间的增量" bodyClassName="table-flush">
          {counters?.start && counters.now ? <>
            <Table size="small" pagination={false} rowKey="key"
              dataSource={COUNTER_KINDS.filter(([key]) => counters.now?.[key]).map(([key, label]) => ({ key, label }))}
              columns={[
                { title: '项目', dataIndex: 'label' },
                { title: '尝试', dataIndex: 'key', render: (k: string) => counterDelta(counters.now?.[k]?.attempt, counters.start?.[k]?.attempt) },
                {
                  title: '失败', dataIndex: 'key', render: (k: string) => {
                    const d = counterDelta(counters.now?.[k]?.failure, counters.start?.[k]?.failure);
                    return d.startsWith('+') ? <Tag size="small" color={TAG_COLOR.danger}>{d}</Tag> : d;
                  },
                },
                { title: '链路失败', dataIndex: 'key', render: (k: string) => hasLinkLoss(k) ? counterDelta(counters.now?.[k]?.lost, counters.start?.[k]?.lost) : '—' },
              ]} />
            <p className="engineering-muted capture-footnote">起点 {clock(capture.started)}，最近读取 {clock(counters.at)}。基带忙时会跳过一次读取。</p>
          </> : <p className="engineering-muted capture-footnote">
            {running ? '等待基带空闲后读取计数起点。' : '这轮没有读到计数，基带当时一直被其他操作占用。'}
          </p>}
        </PageCard>
      </TwoCol>

      <PageCard title="事件时间线" hint="最新在前" bodyClassName="table-flush">
        <div className="capture-filter">
          <Select size="small" aria-label="事件类型" value={kind} onChange={(v) => setKind(String(v))}
            optionList={[{ value: '', label: `全部事件（${events.length}）` },
              ...Object.entries(EVENT_KINDS).map(([value, { label }]) => ({ value, label: `${label}（${counts[value] ?? 0}）` }))]} />
          {!kind && <label className="control-toggle-end">
            <Switch size="small" checked={showSignal} onChange={setShowSignal} aria-label="显示信号通知" />显示信号通知
          </label>}
        </div>
        <Table size="small" rowKey="key" dataSource={visible} className="capture-timeline"
          pagination={visible.length > 20 ? { pageSize: 20 } : false}
          empty={running ? '正在等待基带通知…' : kind ? '这轮没有收到这类事件。' : '这轮没有收到基带通知。'}
          columns={compact ? [
            { title: '时间', dataIndex: 'at', width: 80, render: (t: number) => <span className="mono">{clock(t)}</span> },
            { title: '事件', dataIndex: 'key', render: (_: number, e: TraceEvent) => <div className="capture-event">{tag(e)}<span>{eventText(e)}</span></div> },
          ] : [
            { title: '时间', dataIndex: 'at', width: 96, render: (t: number) => <span className="mono">{clock(t)}</span> },
            { title: '事件', dataIndex: 'type', width: 112, render: (_: string, e: TraceEvent) => tag(e) },
            { title: '内容', dataIndex: 'key', render: (_: number, e: TraceEvent) => eventText(e) },
          ]} />
      </PageCard>
    </>}
  </>;
}
