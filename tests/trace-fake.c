/* Test double for the vendor callbacks used by dlink-cell-diag trace. Callbacks fire on a thread. */
#include <pthread.h>
#include <string.h>
#include <unistd.h>
#include "ql_nw.h"

static ql_nw_data_reg_ind_cb reg_cb;
static ql_nw_signal_strength_ind_cb signal_cb;
static ql_nw_ecell_info_ind_cb cell_cb;
static ql_nw_cscon_ind_cb rrc_cb;
static ql_nw_enwrejac_info_ind_cb reject_cb;
static ql_nw_nr_throughput_ind_cb nr_cb;
static ql_nw_lte_throughput_ind_cb lte_cb;
static int counter_calls;

static void *modem(void *arg)
{
    (void)arg;
    usleep(200000);
    ql_nw_reg_status_info_t reg = {.reg_state = QL_NW_SERVICE_FULL, .radio_tech = QL_NW_RADIO_TECH_NR5G};
    memcpy(reg.mcc, "460", 4);
    memcpy(reg.mnc, "01", 3);
    reg_cb(&reg);
    ql_nw_cscon_info_t rrc = {.con_status = {.mode = 1, .state = 8, .access = 5, .core_network = 1}};
    rrc_cb(&rrc);
    static ql_nw_cell_info_t cells;
    cells.serving_rat = QL_NW_RADIO_TECH_NR5G;
    cells.nr_info_valid = 1;
    cells.nr_info_len = 1;
    cells.nr_info[0] = (ql_nw_nr_info_t){.cid = 12988719120ULL, .pci = 229, .nr_arfcn = 633984};
    cell_cb(&cells);
    ql_nw_enwrejac_info_t reject = {.rat = 11, .service_rej_cause = 9, .nas_proc = 3, .proc_result = 1,
                                    .mm_lu_rej_cause = 15, .mm_lu_attempt_counter = 2, .plmn_id = "46001\"x"};
    reject_cb(&reject);
    ql_nw_signal_strength_info_t sig = {.has_nr5g = 1};
    sig.nr5g.rsrp = -100;
    signal_cb(&sig, QL_NW_SIGNAL_STRENGTH_LEVEL_MODERATE);
    ql_nw_throughput_info_t a = {100, 10, 5, 1, 900, 300}, b = {200, 20, 6, 2, 950, 320}, c = {300, 30, 7, 3, 980, 330};
    nr_cb(&a);
    nr_cb(&b);
    ql_nw_throughput_info_t lte = {50, 5, 255, 0, 400, 100};
    lte_cb(&lte);
    usleep(1100000);
    nr_cb(&c);
    return NULL;
}

int ql_nw_init(NW_IPC_MODE m) { (void)m; return 0; }
int ql_nw_release() { return 0; }
int ql_nw_set_data_reg_ind_cb(ql_nw_data_reg_ind_cb cb) { reg_cb = cb; return 0; }
int ql_nw_set_signal_strength_ind_cb(ql_nw_signal_strength_ind_cb cb) { signal_cb = cb; return 0; }
int ql_nw_set_ecell_info_ind_cb(ql_nw_ecell_info_ind_cb cb) { cell_cb = cb; return 0; }
int ql_nw_set_cscon_ind_cb(ql_nw_cscon_ind_cb cb) { rrc_cb = cb; return 0; }
int ql_nw_set_nw_reject_info_ind_cb(ql_nw_enwrejac_info_ind_cb cb) { reject_cb = cb; return 0; }
int ql_nw_set_nr_throughput_ind_cb(ql_nw_nr_throughput_ind_cb cb) { nr_cb = cb; return 0; }
int ql_nw_set_lte_throughput_ind_cb(ql_nw_lte_throughput_ind_cb cb)
{
    lte_cb = cb;
    pthread_t t;
    return pthread_create(&t, NULL, modem, NULL);
}
int ql_nw_get_data_reg_status(ql_nw_reg_status_info_t *r)
{
    r->reg_state = QL_NW_SERVICE_FULL;
    r->radio_tech = QL_NW_RADIO_TECH_NR5G;
    memcpy(r->mcc, "460", 4);
    memcpy(r->mnc, "01", 3);
    return 0;
}
int ql_nw_get_attach_failure_count(ql_nw_get_attach_fail_count_t *c)
{
    counter_calls++;
    c->nr_rach_attempt.rach_attempt_count = 1000 + (uint64_t)counter_calls * 7;
    c->nr_rach_attempt.rach_failure_count = 3 + (uint64_t)(counter_calls > 1);
    c->nr_ho_attempt.ho_attempt_count = 40 + (uint64_t)counter_calls;
    return 0;
}
int ql_nw_get_pref_nwmode(ql_nw_pref_nwmode_roaming_info_t *p) { (void)p; return -1; }
int ql_nw_get_roaming(ql_nw_pref_nwmode_roaming_info_t *p) { (void)p; return -1; }
int ql_nw_get_endc_status(ql_nw_get_endc_status_req_t *e) { (void)e; return -1; }
