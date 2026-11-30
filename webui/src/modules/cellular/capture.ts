import type { Tone } from '@/ui/tokens';
import { REG_STATES } from './sdk';

export type Counter = { attempt: string; failure: string; lost: string };
export type Counters = Record<string, Counter>;
export type TraceEvent = { at: number; type: string } & Record<string, string | number>;
export type ThroughputSample = {
  at: number; rat: 'NR' | 'LTE'; dl: number; ul: number;
  dl_bler: number | null; ul_bler: number | null; dl_grant: number; ul_grant: number;
};
export type Capture = {
  started: number; ended: number; seconds: number; total: number; dropped: number;
  channels?: Record<string, boolean>; error?: string;
  counters?: { start: Counters | null; now: Counters | null; at: number };
  series?: ThroughputSample[];
  events: TraceEvent[];
};
export type CaptureStatus = { ok?: boolean; running?: boolean; capture?: Capture | null; error?: string };

export const CAPTURE_SECONDS = [
  { value: 30, label: '30 秒' }, { value: 120, label: '2 分钟' }, { value: 300, label: '5 分钟' },
] as const;

export const EVENT_KINDS: Record<string, { label: string; tone: Tone }> = {
  baseline: { label: '采集起点', tone: 'neutral' },
  registration: { label: '驻网变化', tone: 'accent' },
  rrc: { label: 'RRC 状态', tone: 'neutral' },
  cell: { label: '服务小区', tone: 'accent' },
  reject: { label: '接入拒绝', tone: 'danger' },
  signal: { label: '信号通知', tone: 'neutral' },
};
export const CHANNELS: Record<string, string> = {
  registration: '驻网', rrc: 'RRC', cell: '服务小区', reject: '接入拒绝', signal: '信号', throughput: 'MAC 吞吐',
};
export const COUNTER_KINDS: Array<[string, string]> = [
  ['nr_rach', 'NR 随机接入'], ['lte_rach', 'LTE 随机接入'], ['nr_rrc', 'NR RRC 建链'], ['lte_rrc', 'LTE RRC 建链'],
  ['nr_ho', 'NR 切换'], ['lte_ho', 'LTE 切换'], ['nr_scg', 'NR 辅小区组'],
];
/** Only RRC setup and SCG report radio link failures. */
export const hasLinkLoss = (key: string) => key.endsWith('_rrc') || key === 'nr_scg';

// ql_nw_cscon_status_info_t, RG620T SYSLOG guide 2.4.19.3.
const RRC_MODE: Record<number, string> = { 0: '空闲态', 1: '连接态' };
const RRC_STATE: Record<number, string> = {
  0: 'WCDMA URA_PCH', 1: 'WCDMA CELL_PCH', 2: 'WCDMA CELL_FACH', 3: 'WCDMA CELL_DCH',
  7: 'LTE 连接态', 8: 'NR 连接态', 9: 'NR 空闲态',
};
const RRC_DUPLEX: Record<number, string> = { 1: 'WCDMA TDD', 2: 'WCDMA FDD', 3: 'LTE TDD', 4: 'LTE FDD', 5: 'NR' };
const CORE: Record<number, string> = { 0: 'EPC（4G 核心网）', 1: '5GC（5G 核心网）' };

// QL_NW_DENY_REASON_TYPE_E: the registration callback's own numbering, not 3GPP cause values.
const DENY: Record<number, string> = {
  1: 'HLR 中无此 IMSI', 2: '非法 MS', 3: 'VLR 中无此 IMSI', 4: 'IMEI 不被接受', 5: '非法 ME', 6: 'PLMN 不允许',
  7: '位置区不允许', 8: '该位置区不允许漫游', 9: '位置区内无合适小区', 10: '网络故障', 11: 'MAC 校验失败', 12: '同步失败',
  13: '网络拥塞', 14: '鉴权不可接受', 15: '未授权此 CSG', 16: '不支持该服务选项', 17: '未签约该服务选项',
};
// EMM (TS 24.301) and 5GMM (TS 24.501) share these numbers.
const MM: Record<number, string> = {
  3: '非法 UE', 5: 'IMEI 不被接受', 6: '非法 ME', 7: '不允许 4G/5G 服务', 8: '不允许 4G/5G 及非 4G/5G 服务',
  9: '网络无法识别 UE 身份', 10: '被网络隐式注销', 11: 'PLMN 不允许', 12: '跟踪区不允许', 13: '该跟踪区不允许漫游',
  14: '此 PLMN 不允许 4G 服务', 15: '跟踪区内无合适小区', 17: '网络故障', 20: 'MAC 校验失败', 21: '同步失败',
  22: '网络拥塞', 25: '未授权此 CSG', 27: 'N1 模式不允许', 35: '该 PLMN 未授权请求的服务', 62: '无可用网络切片',
  111: '协议错误',
};
// ESM (TS 24.301).
const ESM: Record<number, string> = {
  8: '运营商闭锁', 26: '资源不足', 27: 'APN 缺失或未知', 28: 'PDN 类型未知', 29: '用户鉴权失败',
  30: '被 S-GW/P-GW 拒绝', 31: '请求被拒，原因未说明', 32: '不支持该服务选项', 33: '未签约该服务选项',
  34: '服务选项暂时故障', 36: '正常去激活', 38: '网络故障', 50: '仅允许 IPv4', 51: '仅允许 IPv6',
  52: '仅允许单栈承载', 54: 'PDN 连接不存在', 65: '已达最大承载数', 66: '当前制式不支持此 APN', 111: '协议错误',
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const named = (table: Record<number, string>, v: unknown) => {
  const n = num(v);
  return n == null ? '' : table[n] ?? `代码 ${n}`;
};
const cause = (label: string, table: Record<number, string>, v: unknown) => {
  const n = num(v);
  return n ? `${label} #${n} ${table[n] ?? ''}`.trimEnd() : '';
};

export function eventText(e: TraceEvent): string {
  switch (e.type) {
    case 'baseline':
    case 'registration': {
      const state = num(e.state);
      return [
        e.rat || '无服务',
        state == null ? '' : REG_STATES[state] ?? `状态 ${state}`,
        e.plmn ? `PLMN ${e.plmn}` : '',
        num(e.cause) ? `拒绝：${named(DENY, e.cause)}` : '',
      ].filter(Boolean).join(' · ');
    }
    case 'rrc': {
      const mode = num(e.mode);
      return [
        mode == null ? '' : RRC_MODE[mode] ?? '未知',
        mode === 1 || num(e.state) === 9 ? RRC_STATE[num(e.state) ?? -1] ?? '' : '',
        RRC_DUPLEX[num(e.access) ?? -1] ?? '',
        CORE[num(e.core) ?? -1] ?? '',
      ].filter(Boolean).join(' · ');
    }
    case 'cell':
      return [e.rat, `PCI ${e.pci}`, num(e.arfcn) ? `ARFCN ${e.arfcn}` : '', e.cell && e.cell !== '0' ? `CI ${e.cell}` : '']
        .filter(Boolean).join(' · ');
    case 'signal':
      return `${e.rat} · RSRP ${e.rsrp} dBm`;
    case 'reject': {
      const parts = [
        cause('服务请求', MM, e.service), cause('附着', MM, e.attach), cause('注册更新', MM, e.update),
        cause('5G 移动性', MM, e.mm), cause('鉴权', MM, e.auth), cause('会话 ESM', ESM, e.esm),
      ].filter(Boolean);
      const tries = [
        num(e.attach_tries) ? `附着已试 ${e.attach_tries} 次` : '',
        num(e.mm_tries) ? `5G 注册已试 ${e.mm_tries} 次` : '',
        num(e.update_tries) ? `注册更新已试 ${e.update_tries} 次` : '',
      ].filter(Boolean);
      return [...(parts.length ? parts : ['未带拒绝原因']), ...tries, e.plmn ? `PLMN ${e.plmn}` : '',
        `NAS 流程 ${e.proc} · 结果 ${e.result}`].filter(Boolean).join(' · ');
    }
    default:
      return '';
  }
}

export const eventTone = (e: TraceEvent): Tone => {
  if (e.type === 'registration' || e.type === 'baseline') {
    const state = num(e.state);
    return state === 4 ? 'danger' : state === 2 || state === 6 || state === 9 || state === 10 ? 'success' : 'warning';
  }
  if (e.type === 'rrc') return e.mode === 1 ? 'success' : 'neutral';
  return EVENT_KINDS[e.type]?.tone ?? 'neutral';
};

/** Counters are uint64 strings; a smaller current value means the modem reset them mid-capture. */
export function counterDelta(now?: string, start?: string): string {
  if (now == null || start == null || !/^\d+$/.test(now) || !/^\d+$/.test(start)) return '—';
  const d = BigInt(now) - BigInt(start);
  return d < 0n ? '已重置' : d === 0n ? '0' : `+${d}`;
}

export function rateText(bps: number) {
  if (bps >= 1e9) return `${(bps / 1e9).toFixed(2)} Gbps`;
  if (bps >= 1e6) return `${(bps / 1e6).toFixed(bps >= 1e8 ? 0 : 1)} Mbps`;
  if (bps >= 1e3) return `${(bps / 1e3).toFixed(0)} kbps`;
  return `${bps} bps`;
}

export const clock = (t?: number) => (t ? new Date(t * 1000).toLocaleTimeString('zh-CN', { hour12: false }) : '—');

export function saveCapture(capture: Capture) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(capture, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `rg620t-events-${new Date(capture.started * 1000).toISOString().replace(/[:.]/g, '-')}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
