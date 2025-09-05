import { useEffect, useMemo, useState, useCallback } from "react";
import Login from "./pages/login";

// =========================== NEW: backend base URL ===========================
const API_BASE = "http://localhost:8000"; // change in prod
// ============================================================================

/* =========================== helpers / formatting ========================== */
const currency = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  minimumFractionDigits: 2,
});
const todayStr = () => {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
};
const months = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December"
];
const weekdayShort = ["S","M","T","W","T","F","S"];
const ymd = (d)=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const fromYmd = (s)=>{ const [Y,M,D]=s.split("-").map(Number); return new Date(Y, (M||1)-1, D||1); };
const fmtLong = (d)=> d.toLocaleDateString(undefined,{weekday:"short",year:"numeric",month:"short",day:"numeric"});

/* ===========================================================================
   APP SHELL — shows Login until authenticated, then renders WorkbookApp
   =========================================================================== */
export default function App() {
  const [booted, setBooted] = useState(false);
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    setAuthed(localStorage.getItem("auth") === "1");
    setBooted(true);
  }, []);

  const handleSuccess = useCallback(() => {
    localStorage.setItem("auth", "1");
    setAuthed(true);
  }, []);

  const handleSignOut = useCallback(() => {
    localStorage.removeItem("auth");
    setAuthed(false);
  }, []);

  if (!booted) return null;           // avoid initial flicker

  if (!authed) return <Login onSuccess={handleSuccess} />;

  return <WorkbookApp onSignOut={handleSignOut} />;
}

/* ===========================================================================
   WORKBOOK (your original UI), now with a button to pull from backend
   =========================================================================== */
function WorkbookApp({ onSignOut }) {
  const [activeTab, setActiveTab] = useState("present");
  const maxDate = todayStr();

  /* ------------------------ PAGE 1: Present Day ------------------------ */
  const [datePresent, setDatePresent] = useState(maxDate);
  const [rows, setRows] = useState([
    { id: "T001", totalSales: 0, ghanaSales: 0, subAgent: "", premierPct: 15, ghanaPct: 20 },
  ]);

  // ===================== NEW: load Ghana Net Sales from backend =====================
  const [loadingBackend, setLoadingBackend] = useState(false);
  const [backendErr, setBackendErr] = useState("");

  const loadFromBackend = async () => {
    try {
      setLoadingBackend(true);
      setBackendErr("");

      // TEMP user_id just for local test; later replace with Supabase user’s id (from JWT)
      const url = `${API_BASE}/net-sales?d=${datePresent}&user_id=test-user`;
      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      // Map API → your table shape: put Net Sales into ghanaSales; keep others 0
      // API rows look like: { sub_agent_id, net_sales }
      const mapped = (data || []).map((r, idx) => ({
        id: `T${String(idx + 1).padStart(3, "0")}`, // temporary local ID
        totalSales: 0,
        ghanaSales: Number(r.net_sales || 0),
        subAgent: String(r.sub_agent_id || ""),
        premierPct: 15,
        ghanaPct: 20,
      }));

      if (mapped.length === 0) {
        // keep one empty row but tell the user
        setRows([{ id: "T001", totalSales: 0, ghanaSales: 0, subAgent: "", premierPct: 15, ghanaPct: 20 }]);
        setBackendErr("No data returned for this date.");
      } else {
        setRows(mapped);
      }
    } catch (err) {
      console.error(err);
      setBackendErr("Could not load from backend. Is the API running on :8000?");
    } finally {
      setLoadingBackend(false);
    }
  };
  // ===============================================================================

  const totalsP1 = useMemo(() => {
    const x = rows.reduce(
      (a, r) => {
        const tot = +r.totalSales || 0;
        const gha = +r.ghanaSales || 0;
        const pc = +r.premierPct || 0;
        const gc = +r.ghanaPct || 0;
        a.totalSales += tot;
        a.ghanaSales += gha;
        a.commissions += (tot * pc) / 100 + (gha * gc) / 100;
        return a;
      },
      { totalSales: 0, ghanaSales: 0, commissions: 0 }
    );
    return { ...x, activeTerminals: rows.length };
  }, [rows]);

  const handleRowChange = (i, key, val) =>
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, [key]: val } : r)));
  const addRow = () =>
    setRows((p) => [
      ...p,
      {
        id: `T${String(p.length + 1).padStart(3, "0")}`,
        totalSales: 0,
        ghanaSales: 0,
        subAgent: "",
        premierPct: 15,
        ghanaPct: 20,
      },
    ]);
  const deleteRow = (i) => setRows((p) => p.filter((_, idx) => idx !== i));
  const onSavePresent = () => {
    console.log("Present Day payload", { date: datePresent, rows, totalsP1 });
    alert("Present Day saved (mock). Check console for payload.");
  };

  /* --------------------- PAGE 2: Amount to Pay --------------------- */
  const [dateAmount, setDateAmount] = useState(maxDate);
  const [ledger, setLedger] = useState({}); // { [key]: { yesterday, ticket, cash } }

  useEffect(() => {
    setLedger((prev) => {
      const next = { ...prev };
      const keys = new Set(rows.map((r) => (r.subAgent?.trim() ? r.subAgent.trim() : r.id)));
      Object.keys(next).forEach((k) => !keys.has(k) && delete next[k]);
      keys.forEach((k) => (next[k] ??= { yesterday: 0, ticket: 0, cash: 0 }));
      return next;
    });
  }, [rows]);

  const lines = useMemo(() => {
    return rows.map((r) => {
      const premier = +r.totalSales || 0;
      const ghana = +r.ghanaSales || 0;
      const premPct = +r.premierPct || 0;
      const ghaPct = +r.ghanaPct || 0;
      const commission = (premier * premPct) / 100 + (ghana * ghaPct) / 100;
      const toPay = premier + ghana - commission;

      const key = r.subAgent?.trim() ? r.subAgent.trim() : r.id;
      const e = ledger[key] || { yesterday: 0, ticket: 0, cash: 0 };
      const yesterday = +e.yesterday || 0;
      const ticket = +e.ticket || 0;
      const cash = +e.cash || 0;

      const balance = toPay + yesterday - ticket - cash;
      const paid = ticket + cash;

      let status = "Pending";
      if (balance < 0) status = "Owed";
      else if (balance === 0 && toPay + yesterday > 0) status = "Paid";
      else if (paid > 0 && balance > 0) status = "Partial";

      return { key, toPay, yesterday, ticket, cash, balance, status };
    });
  }, [rows, ledger]);

  const totalsP2 = useMemo(
    () =>
      lines.reduce(
        (a, l) => {
          a.toPay += l.toPay;
          a.paid += l.ticket + l.cash;
          a.outstanding += Math.max(0, l.balance);
          return a;
        },
        { toPay: 0, paid: 0, outstanding: 0 }
      ),
    [lines]
  );

  const setLedgerField = (k, f, v) => setLedger((p) => ({ ...p, [k]: { ...p[k], [f]: v } }));
  const onSavePayments = () => {
    console.log("Amount to Pay payload", { date: dateAmount, lines, ledger, totalsP2 });
    alert("Payments saved (mock). Check console for payload.");
  };

  /* --------------------------- PAGE 3: REPORT --------------------------- */
  const [reportFrom, setReportFrom] = useState(maxDate);
  const [reportTo, setReportTo] = useState(maxDate);
  const [reportRows, setReportRows] = useState([
    { id: "A001", totalSales: 0, ghanaSales: 0, agencyName: "Agency Name", premierPct: 5, ghanaPct: 0 },
  ]);

  const reportTotals = useMemo(() => {
    return reportRows.reduce(
      (a, r) => {
        const tot = +r.totalSales || 0;
        const gha = +r.ghanaSales || 0;
        const pc = +r.premierPct || 0;
        const gc = +r.ghanaPct || 0;
        a.totalSales += tot;
        a.ghanaSales += gha;
        a.commissions += (tot * pc) / 100 + (gha * gc) / 100;
        return a;
      },
      { totalSales: 0, ghanaSales: 0, commissions: 0 }
    );
  }, [reportRows]);

  const changeReportRow = (i, k, v) =>
    setReportRows((p) => p.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));
  const addReportRow = () =>
    setReportRows((p) => [
      ...p,
      {
        id: `A${String(p.length + 1).padStart(3, "0")}`,
        totalSales: 0,
        ghanaSales: 0,
        agencyName: "Agency Name",
        premierPct: 5,
        ghanaPct: 0,
      },
    ]);
  const deleteReportRow = (i) => setReportRows((p) => p.filter((_, idx) => idx !== i));
  const saveReport = () => {
    console.log("Report saved (mock)", { from: reportFrom, to: reportTo, rows: reportRows, reportTotals });
    alert("Report saved (mock). Check console for payload.");
  };

  /* --------------------------- PAGE 4: SETTINGS -------------------------- */
  const [settingsTab, setSettingsTab] = useState("agencies"); // agencies | subagents | commissions

  // Agencies
  const [agencies, setAgencies] = useState([
    { id: "A001", name: "Accra Central Agency", principal: "John Mensah", location: "Accra Central", terminals: 15 },
    { id: "A002", name: "Kumasi Branch", principal: "Mary Asante", location: "Kumasi", terminals: 12 },
  ]);
  const setAgencyField = (idx, key, val) =>
    setAgencies((p) => p.map((a, i) => (i === idx ? { ...a, [key]: key === "terminals" ? Number(val) : val } : a)));
  const deleteAgency = (idx) => setAgencies((p) => p.filter((_, i) => i !== idx));
  const saveAgencies = () => {
    console.log("Agencies saved (mock)", agencies);
    alert("Agencies saved (mock). Check console for payload.");
  };

  // Sub-Agents
  const [subAgents, setSubAgents] = useState([
    { id: "S001", name: "Kwame Boateng", agencyId: "A001", phone: "0244123456", premierPct: 15, ghanaPct: 20, terminals: ["T001", "T002"] },
    { id: "S002", name: "Ama Serwaa", agencyId: "A001", phone: "0244789012", premierPct: 16, ghanaPct: 21, terminals: ["T003"] },
  ]);
  const addSubAgent = () =>
    setSubAgents((p) => [
      ...p,
      { id: `S${String(p.length + 1).padStart(3, "0")}`, name: "", agencyId: agencies[0]?.id || "", phone: "", premierPct: 15, ghanaPct: 20, terminals: [] },
    ]);
  const setSubAgentField = (idx, key, val) =>
    setSubAgents((p) => p.map((s, i) => (i === idx ? { ...s, [key]: key.includes("Pct") ? Number(val) : val } : s)));
  const deleteSubAgent = (idx) => setSubAgents((p) => p.filter((_, i) => i !== idx));
  const saveSubAgents = () => {
    console.log("Sub-Agents saved (mock)", subAgents);
    alert("Sub-Agents saved (mock). Check console for payload.");
  };

  // % Commissions
  const [defaultRates, setDefaultRates] = useState({ premierSub: 15, ghanaSub: 20, principal: 5 });
  const setRate = (key, value) =>
    setDefaultRates((p) => ({ ...p, [key]: Math.max(0, Math.min(100, Number(value))) }));
  const premierCompany = Math.max(0, 100 - defaultRates.principal - defaultRates.premierSub);
  const ghanaCompany = Math.max(0, 100 - defaultRates.principal - defaultRates.ghanaSub);

  // Add Agency modal (for Agencies tab)
  const [showAddAgency, setShowAddAgency] = useState(false);
  const [newCreds, setNewCreds] = useState({ username: "", password: "" });
  const submitAddAgency = () => {
    console.log("Add Agency (mock) credentials:", newCreds);
    setShowAddAgency(false);
    alert("Agency added (mock). Backend hookup comes later.");
  };

  /* --------------------------------- RENDER -------------------------------- */
  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">
      {/* Header */}
      <header className="bg-gradient-to-r from-blue-800 to-teal-500 text-white shadow">
        <div className="px-4 py-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 place-items-center rounded-xl bg-white/20">
                <AppIcon className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl font-semibold leading-tight">Premier Lotto</h1>
                <p className="text-sm text-white/80">Sales Workbook System</p>
              </div>
              <span className="ml-3 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold uppercase tracking-wide">
                MVP v1.0
              </span>
            </div>

            <div className="flex items-center gap-3">
              <nav className="flex items-center gap-3 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <TopTab active={activeTab === "present"} label="Present Day" sub="Daily Sales Entry" onClick={() => setActiveTab("present")} />
                <TopTab active={activeTab === "amount"} label="Amount to Pay" sub="Commission Calculations" onClick={() => setActiveTab("amount")} />
                <TopTab active={activeTab === "report"} label="Report" sub="Agency Report" onClick={() => setActiveTab("report")} />
                <TopTab active={activeTab === "settings"} label="Settings" sub="Agency Management" onClick={() => setActiveTab("settings")} />
              </nav>

              <button
                onClick={onSignOut}
                className="hidden sm:inline-flex h-10 items-center rounded-lg bg-white/15 px-3 text-sm font-medium hover:bg-white/25"
                title="Sign out"
              >
                Sign out
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="px-4 py-6 max-w-[1600px] mx-auto w-full">
        {/* ------------------------- PAGE 1: Present Day ------------------------- */}
        {activeTab === "present" && (
          <>
            <HeaderRow
              title="Present Day Sales Entry"
              desc="Record daily sales data for terminals and sub-agents"
              date={datePresent}
              setDate={setDatePresent}
              maxDate={maxDate}
              cta={{ label: "Save Data", onClick: onSavePresent, icon: <DiskIcon className="h-4 w-4" /> }}
            />

            {/* ====================== NEW: Backend load controls ====================== */}
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <button
                onClick={loadFromBackend}
                disabled={loadingBackend}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow hover:bg-emerald-700 disabled:opacity-60"
              >
                {loadingBackend ? "Loading…" : "Load Ghana Net Sales (backend)"}
              </button>
              {backendErr && <span className="text-sm text-rose-600">{backendErr}</span>}
              <span className="text-xs text-slate-500">Calls {API_BASE}/net-sales?d={datePresent}</span>
            </div>
            {/* ======================================================================= */}

            <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KPICard title="Total Sales" value={currency.format(totalsP1.totalSales)} />
              <KPICard title="Ghana Sales" value={currency.format(totalsP1.ghanaSales)} tone="success" />
              <KPICard title="Total Commissions" value={currency.format(totalsP1.commissions)} tone="muted" />
              <KPICard title="Active Terminals" value={String(totalsP1.activeTerminals)} tone="info" />
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-[800px] w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold">
                      <th>Terminal / Sub-Agent</th>
                      <th>Total Sales (₦)</th>
                      <th>Ghana Sales (₦)</th>
                      <th>Sub-Agent Name</th>
                      <th>Premier %</th>
                      <th>Ghana %</th>
                      <th>Commission</th>
                      <th className="text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => {
                      const commission =
                        ((+r.totalSales || 0) * (+r.premierPct || 0)) / 100 +
                        ((+r.ghanaSales || 0) * (+r.ghanaPct || 0)) / 100;
                      return (
                        <tr key={r.id} className="border-t border-slate-100 hover:bg-slate-50/50">
                          <td className="px-4 py-3">
                            <input
                              value={r.id}
                              onChange={(e) => handleRowChange(i, "id", e.target.value)}
                              className="h-10 w-24 rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <NumberInput value={r.totalSales} onChange={(v) => handleRowChange(i, "totalSales", v)} placeholder="0.00" />
                          </td>
                          <td className="px-4 py-3">
                            <NumberInput value={r.ghanaSales} onChange={(v) => handleRowChange(i, "ghanaSales", v)} placeholder="0.00" />
                          </td>
                          <td className="px-4 py-3">
                            <input
                              value={r.subAgent}
                              onChange={(e) => handleRowChange(i, "subAgent", e.target.value)}
                              placeholder="Agent Name"
                              className="h-10 w-44 rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <PercentInput value={r.premierPct} onChange={(v) => handleRowChange(i, "premierPct", v)} />
                          </td>
                          <td className="px-4 py-3">
                            <PercentInput value={r.ghanaPct} onChange={(v) => handleRowChange(i, "ghanaPct", v)} />
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                              {currency.format(commission)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              onClick={() => deleteRow(i)}
                              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 shadow-sm hover:bg-rose-50 hover:text-rose-600"
                              title="Delete row"
                            >
                              <TrashIcon className="h-5 w-5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-4">
                <button
                  onClick={addRow}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  <span className="grid h-5 w-5 place-items-center rounded-md bg-blue-600 text-white">+</span>
                  Add Terminal Entry
                </button>
                <p className="text-xs text-slate-500">
                  Currency: <span className="font-medium">Nigerian Naira (₦)</span>
                </p>
              </div>
            </section>
          </>
        )}

        {/* ----------------------- PAGE 2: Amount to Pay ----------------------- */}
        {activeTab === "amount" && (
          <>
            <HeaderRow
              title="Amount to Pay"
              desc="Commission calculations and payment tracking"
              date={dateAmount}
              setDate={setDateAmount}
              maxDate={maxDate}
              cta={{ label: "Save Payments", onClick: onSavePayments, icon: <CalcIcon className="h-4 w-4" /> }}
            />

            <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KPICard title="Total to Pay" value={currency.format(totalsP2.toPay)} tone="info" />
              <KPICard title="Total Paid" value={currency.format(totalsP2.paid)} tone="success" />
              <KPICard title="Outstanding Balance" value={currency.format(totalsP2.outstanding)} tone="warning" />
              <KPICard title="Total Commissions" value={currency.format(totalsP1.commissions)} tone="muted" />
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-[980px] w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold">
                      <th>Sub-Agent/Ter ID</th>
                      <th>To Pay (₦)</th>
                      <th>Yesterday Balance (₦)</th>
                      <th>Ticket (₦)</th>
                      <th>Cash Payment (₦)</th>
                      <th>Balance (₦)</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => (
                      <tr key={l.key} className="border-t border-slate-100 hover:bg-slate-50/50">
                        <td className="px-4 py-3">{l.key}</td>
                        <td className="px-4 py-3">
                          <input value={currency.format(l.toPay)} readOnly className="h-10 w-36 cursor-not-allowed rounded-lg border border-slate-200 bg-white px-3 text-sm" />
                        </td>
                        <td className="px-4 py-3">
                          <NumberInput value={l.yesterday} onChange={(v) => setLedgerField(l.key, "yesterday", v)} placeholder="0.00" />
                        </td>
                        <td className="px-4 py-3">
                          <NumberInput value={l.ticket} onChange={(v) => setLedgerField(l.key, "ticket", v)} placeholder="0.00" />
                        </td>
                        <td className="px-4 py-3">
                          <NumberInput value={l.cash} onChange={(v) => setLedgerField(l.key, "cash", v)} placeholder="0.00" />
                        </td>
                        <td className="px-4 py-3">
                          <input value={currency.format(l.balance)} readOnly className="h-10 w-36 cursor-not-allowed rounded-lg border border-slate-200 bg-white px-3 text-sm" />
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge status={l.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-end gap-3 border-t border-slate-100 px-4 py-4">
                <p className="text-xs text-slate-500">
                  Status auto-updates. Negative balance shows as <span className="font-medium">Owed</span>.
                </p>
              </div>
            </section>
          </>
        )}

        {/* -------------------------- PAGE 3: REPORT -------------------------- */}
        {activeTab === "report" && (
          <>
            <HeaderRowRange
              title="Agency Report"
              desc="Shows Agency report"
              fromDate={reportFrom}
              setFromDate={setReportFrom}
              toDate={reportTo}
              setToDate={setReportTo}
              maxDate={maxDate}
              cta={{ label: "Save Data", onClick: saveReport, icon: <DiskIcon className="h-4 w-4" /> }}
            />

            <section className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <KPICard title="Total Sales" value={currency.format(reportTotals.totalSales)} />
              <KPICard title="Ghana Sales" value={currency.format(reportTotals.ghanaSales)} tone="success" />
              <KPICard title="Total Commissions" value={currency.format(reportTotals.commissions)} tone="muted" />
              <KPICard title="Active Terminals" value={String(reportRows.length)} tone="info" />
            </section>

            <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-[980px] w-full text-left text-sm">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-semibold">
                      <th>Agency ID</th>
                      <th>Total Sales (₦)</th>
                      <th>Ghana Sales (₦)</th>
                      <th>Agency Name</th>
                      <th>Premier %</th>
                      <th>Ghana %</th>
                      <th>Commission</th>
                      <th className="text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reportRows.map((r, i) => {
                      const commission =
                        ((+r.totalSales || 0) * (+r.premierPct || 0)) / 100 +
                        ((+r.ghanaSales || 0) * (+r.ghanaPct || 0)) / 100;
                      return (
                        <tr key={i} className="border-t border-slate-100 hover:bg-slate-50/50">
                          <td className="px-4 py-3">
                            <input
                              value={r.id}
                              onChange={(e) => changeReportRow(i, "id", e.target.value)}
                              className="h-10 w-24 rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <NumberInput value={r.totalSales} onChange={(v) => changeReportRow(i, "totalSales", v)} />
                          </td>
                          <td className="px-4 py-3">
                            <NumberInput value={r.ghanaSales} onChange={(v) => changeReportRow(i, "ghanaSales", v)} />
                          </td>
                          <td className="px-4 py-3">
                            <input
                              value={r.agencyName}
                              onChange={(e) => changeReportRow(i, "agencyName", e.target.value)}
                              className="h-10 w-44 rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <PercentInput value={r.premierPct} onChange={(v) => changeReportRow(i, "premierPct", v)} />
                          </td>
                          <td className="px-4 py-3">
                            <PercentInput value={r.ghanaPct} onChange={(v) => changeReportRow(i, "ghanaPct", v)} />
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-700">
                              {currency.format(commission)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <button
                              onClick={() => deleteReportRow(i)}
                              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 shadow-sm hover:bg-rose-50 hover:text-rose-600"
                              title="Delete row"
                            >
                              <TrashIcon className="h-5 w-5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-4">
                <button
                  onClick={addReportRow}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  <span className="grid h-5 w-5 place-items-center rounded-md bg-blue-600 text-white">+</span>
                  Add Agency
                </button>
              </div>
            </section>
          </>
        )}

        {/* --------------------------- PAGE 4: SETTINGS -------------------------- */}
        {activeTab === "settings" && (
          <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-6 flex items-center gap-3">
              <SettingsIcon className="h-6 w-6 text-blue-600" />
              <div>
                <h2 className="text-2xl font-semibold">System Settings</h2>
                <p className="text-sm text-slate-600">Manage agencies, sub-agents, and commission settings</p>
              </div>
            </div>

            <SettingsTabs settingsTab={settingsTab} setSettingsTab={setSettingsTab} />

            {settingsTab === "agencies" && (
              <div className="mb-4 mt-2 flex flex-wrap items-center gap-2 pl-1">
                <button
                  onClick={() => setShowAddAgency(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  <span className="grid h-5 w-5 place-items-center rounded-md bg-blue-600 text-white">+</span>
                  Add Agency
                </button>
                <button
                  onClick={saveAgencies}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow hover:bg-blue-700"
                >
                  <DiskIcon className="h-4 w-4" />
                  Save
                </button>
              </div>
            )}

            {settingsTab === "subagents" && (
              <div className="mb-4 mt-2 flex flex-wrap items-center gap-2 pl-1">
                <button
                  onClick={addSubAgent}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
                >
                  <span className="grid h-5 w-5 place-items-center rounded-md bg-blue-600 text-white">+</span>
                  Add Sub-Agent
                </button>
                <button
                  onClick={saveSubAgents}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white shadow hover:bg-blue-700"
                >
                  <DiskIcon className="h-4 w-4" />
                  Save
                </button>
              </div>
            )}

            {settingsTab === "agencies" && (
              <>
                <h3 className="mb-3 text-lg font-semibold">Agency Management</h3>
                <div className="space-y-4">
                  {agencies.map((a, i) => (
                    <div key={a.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                        <LabeledInput label="Agency Name" value={a.name} onChange={(v) => setAgencyField(i, "name", v)} />
                        <LabeledInput label="Principal Agent" value={a.principal} onChange={(v) => setAgencyField(i, "principal", v)} />
                        <LabeledInput label="Location" value={a.location} onChange={(v) => setAgencyField(i, "location", v)} />
                        <LabeledNumber label="Terminal Count" value={a.terminals} onChange={(v) => setAgencyField(i, "terminals", v)} min={0} />
                      </div>
                      <div className="mt-3 flex justify-end">
                        <button
                          onClick={() => deleteAgency(i)}
                          className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 shadow-sm hover:bg-rose-50 hover:text-rose-600"
                          title="Remove agency"
                        >
                          <TrashIcon className="h-5 w-5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {settingsTab === "subagents" && (
              <>
                <h3 className="mb-3 text-lg font-semibold">Sub-Agent Management</h3>
                <div className="space-y-4">
                  {subAgents.map((s, i) => {
                    const agency = agencies.find((a) => a.id === s.agencyId);
                    return (
                      <div key={s.id} className="rounded-xl border border-green-300 bg-white p-4 shadow-sm">
                        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
                          <LabeledInput label="Sub-Agent Name" value={s.name} onChange={(v) => setSubAgentField(i, "name", v)} />
                          <div>
                            <div className="mb-1 text-xs font-medium text-slate-600">Agency</div>
                            <select
                              value={s.agencyId}
                              onChange={(e) => setSubAgentField(i, "agencyId", e.target.value)}
                              className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                            >
                              {agencies.map((a) => (
                                <option key={a.id} value={a.id}>{a.name}</option>
                              ))}
                            </select>
                          </div>
                          <LabeledInput label="Phone" value={s.phone} onChange={(v) => setSubAgentField(i, "phone", v)} />
                          <LabeledNumber label="Premier %" value={s.premierPct} onChange={(v) => setSubAgentField(i, "premierPct", v)} />
                          <LabeledNumber label="Ghana %" value={s.ghanaPct} onChange={(v) => setSubAgentField(i, "ghanaPct", v)} />
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          {agency && <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{agency.name}</span>}
                          {s.terminals?.length > 0 && (
                            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">Terminals: {s.terminals.join(", ")}</span>
                          )}
                          <div className="ml-auto">
                            <button
                              onClick={() => deleteSubAgent(i)}
                              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 shadow-sm hover:bg-rose-50 hover:text-rose-600"
                              title="Remove sub-agent"
                            >
                              <TrashIcon className="h-5 w-5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {settingsTab === "commissions" && (
              <>
                <h3 className="mb-3 text-lg font-semibold">Default Commission Rates</h3>
                <div className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <div className="mb-1 text-sm font-medium text-slate-700">Premier Games Sub-Agent %</div>
                      <PercentInput value={defaultRates.premierSub} onChange={(v) => setRate("premierSub", v)} />
                      <p className="mt-1 text-xs text-slate-500">Default: 15%</p>
                    </div>
                    <div>
                      <div className="mb-1 text-sm font-medium text-slate-700">Ghana Game Sub-Agent %</div>
                      <PercentInput value={defaultRates.ghanaSub} onChange={(v) => setRate("ghanaSub", v)} />
                      <p className="mt-1 text-xs text-slate-500">Default: 20%</p>
                    </div>
                    <div>
                      <div className="mb-1 text-sm font-medium text-slate-700">Principal Agent %</div>
                      <PercentInput value={defaultRates.principal} onChange={(v) => setRate("principal", v)} />
                      <p className="mt-1 text-xs text-slate-500">Default: 5%</p>
                    </div>
                  </div>
                </div>

                <h3 className="mb-3 text-lg font-semibold">Commission Structure Overview</h3>
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h4 className="mb-3 text-base font-semibold text-blue-700">Premier Games (5 per day)</h4>
                    <ul className="space-y-2 text-sm">
                      <StructureRow label="Premier Lotto Company:" value={`${premierCompany}%`} />
                      <StructureRow label="Principal Agent:" value={`${defaultRates.principal}%`} />
                      <StructureRow label="Sub-Agent:" value={`${defaultRates.premierSub}%`} />
                    </ul>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
                    <h4 className="mb-3 text-base font-semibold text-emerald-700">Ghana Game (1 per day)</h4>
                    <ul className="space-y-2 text-sm">
                      <StructureRow label="Premier Lotto Company:" value={`${ghanaCompany}%`} />
                      <StructureRow label="Principal Agent:" value={`${defaultRates.principal}%`} />
                      <StructureRow label="Sub-Agent:" value={`${defaultRates.ghanaSub}%`} />
                    </ul>
                  </div>
                </div>
              </>
            )}
          </section>
        )}
      </main>

      {/* Add Agency modal */}
      {showAddAgency && (
        <div className="fixed inset-0 z-50 grid place-items-center">
          <div className="absolute inset-0 bg-black/50" onClick={() => setShowAddAgency(false)} />
          <div className="relative z-10 w-[92vw] max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
            <h3 className="mb-2 text-2xl font-semibold text-center">Add Agency</h3>
            <p className="mb-8 text-center text-slate-600">
              Enter same details as used for Sub-Agent Tolls Website
            </p>
            <div className="space-y-5">
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">User name</label>
                <input
                  value={newCreds.username}
                  onChange={(e) => setNewCreds((p) => ({ ...p, username: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                  placeholder="Enter username"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium text-slate-700">Password</label>
                <input
                  type="password"
                  value={newCreds.password}
                  onChange={(e) => setNewCreds((p) => ({ ...p, password: e.target.value }))}
                  className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
                  placeholder="Enter password"
                />
              </div>
              <button
                onClick={submitAddAgency}
                className="mt-2 w-full rounded-2xl bg-gradient-to-r from-blue-600 to-teal-500 px-6 py-3 text-sm font-semibold text-white shadow hover:opacity-95 active:scale-[.99]"
              >
                Add Agency
              </button>
              <div className="text-center text-sm text-slate-600">
                Having Difficulty? Click{" "}
                <a className="font-semibold text-blue-600 hover:underline" href="#" onClick={(e) => e.preventDefault()}>
                  Help
                </a>
              </div>
            </div>
            <button
              onClick={() => setShowAddAgency(false)}
              className="absolute right-3 top-3 rounded-full border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-100"
              aria-label="Close"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================== reusable UI ============================== */
function HeaderRow({ title, desc, date, setDate, maxDate, cta }) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <h2 className="text-2xl font-semibold">{title}</h2>
        <p className="text-sm text-slate-600">{desc}</p>
      </div>

      <div className="flex items-end gap-3">
        <div className="flex w-full max-w-xs flex-col">
          <label className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">Date</label>
          <DateInput value={date} onChange={setDate} max={maxDate} />
        </div>
        <button
          onClick={cta.onClick}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow hover:bg-blue-700 active:scale-[.99]"
        >
          {cta.icon}
          {cta.label}
        </button>
      </div>
    </div>
  );
}
function HeaderRowRange({ title, desc, fromDate, setFromDate, toDate, setToDate, maxDate, cta }) {
  return (
    <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div>
        <h2 className="text-2xl font-semibold">{title}</h2>
        <p className="text-sm text-slate-600">{desc}</p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex w/full max-w-xs flex-col">
          <label className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">From</label>
          <DateInput value={fromDate} onChange={setFromDate} max={maxDate} />
        </div>
        <div className="flex w/full max-w-xs flex-col">
          <label className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">To</label>
          <DateInput value={toDate} onChange={setToDate} max={maxDate} />
        </div>
        <button
          onClick={cta.onClick}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-medium text-white shadow hover:bg-blue-700 active:scale-[.99]"
        >
          {cta.icon}
          {cta.label}
        </button>
      </div>
    </div>
  );
}

/* Header tabs: ACTIVE = blue card */
function TopTab({ active, label, sub, onClick }) {
  const base = "rounded-2xl px-4 py-3 text-left border shadow-sm transition";
  const activeClasses = "bg-blue-600 text-white border-blue-600 shadow-md hover:bg-blue-700";
  const idleClasses = "bg-white text-slate-900 border-white/40 hover:bg-slate-50";
  return (
    <button
      onClick={onClick}
      className={[base, active ? activeClasses : idleClasses].join(" ")}
      aria-current={active ? "page" : undefined}
    >
      <div className="text-sm font-semibold whitespace-nowrap">{label}</div>
      <div className={active ? "text-[11px] leading-tight text-white/90" : "text-[11px] leading-tight text-slate-600"}>
        {sub}
      </div>
    </button>
  );
}

/* KPI cards with friendly tones */
function KPICard({ title, value, tone = "default" }) {
  const base = "rounded-xl border p-4 shadow-sm";
  const toneClasses =
    tone === "success"
      ? "bg-emerald-50 text-emerald-700 border-emerald-100"
      : tone === "warning"
      ? "bg-amber-50 text-amber-700 border-amber-100"
      : tone === "danger"
      ? "bg-rose-50 text-rose-700 border-rose-100"
      : tone === "info"
      ? "bg-sky-50 text-sky-700 border-sky-100"
      : "bg-white text-slate-800 border-slate-200";
  return (
    <div className={`${base} ${toneClasses}`}>
      <div className="text-sm opacity-80">{title}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  );
}

function NumberInput({ value, onChange, placeholder = "0.00" }) {
  return (
    <input
      type="number"
      inputMode="decimal"
      step="0.01"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="h-10 w-36 rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
    />
  );
}
function PercentInput({ value, onChange }) {
  return (
    <div className="relative">
      <input
        type="number"
        step="1"
        min="0"
        max="100"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-32 rounded-lg border border-slate-200 bg-white px-3 pr-8 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
      />
      <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs text-slate-500">%</span>
    </div>
  );
}
function LabeledInput({ label, value, onChange, placeholder }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-600">{label}</div>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
      />
    </div>
  );
}
function LabeledNumber({ label, value, onChange, min = 0 }) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-slate-600">{label}</div>
      <input
        type="number"
        min={min}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none"
      />
    </div>
  );
}
function StatusBadge({ status }) {
  const map = {
    Pending: "bg-slate-100 text-slate-700",
    Partial: "bg-amber-100 text-amber-800",
    Paid: "bg-emerald-100 text-emerald-700",
    Owed: "bg-sky-100 text-sky-700",
  };
  return (
    <span className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${map[status] || map.Pending}`}>
      {status}
    </span>
  );
}
function StructureRow({ label, value }) {
  return (
    <li className="flex items-center justify-between gap-3">
      <span className="text-slate-700">{label}</span>
      <span className="min-w-[54px] rounded-full bg-slate-100 px-2 py-1 text-center text-xs font-semibold text-slate-700">
        {value}
      </span>
    </li>
  );
}

/* ============================== Date Picker =============================== */
function DateInput({ value, onChange, max }) {
  const [open, setOpen] = useState(false);
  const selected = fromYmd(value);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-10 w-full sm:w-56 rounded-lg border border-slate-200 bg-white px-3 text-left text-sm shadow-sm hover:bg-slate-50"
        title="Pick date"
      >
        <div className="flex items-center justify-between">
          <span className="truncate">{fmtLong(selected)}</span>
          <svg className="h-4 w-4 text-slate-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M7 10l5 5 5-5" />
          </svg>
        </div>
      </button>

      {open && (
        <CalendarDialog
          initialDate={selected}
          max={fromYmd(max)}
          onCancel={() => setOpen(false)}
          onOk={(d) => { onChange(ymd(d)); setOpen(false); }}
        />
      )}
    </>
  );
}

function CalendarDialog({ initialDate, onOk, onCancel, max }) {
  const [cursor, setCursor] = useState(new Date(initialDate.getFullYear(), initialDate.getMonth(), 1));
  const [temp, setTemp] = useState(initialDate);

  const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
  const startWeekday = new Date(cursor.getFullYear(), cursor.getMonth(), 1).getDay();

  const prevMonth = () => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1));
  const nextMonth = () => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1));

  const isFuture = (d) => d > max;
  const isSameDay = (a,b)=> a.getFullYear()===b.getFullYear() && a.getMonth()===b.getMonth() && a.getDate()===b.getDate();

  const cells = [];
  for (let i=0;i<startWeekday;i++) cells.push(null);
  for (let d=1; d<=daysInMonth; d++) cells.push(new Date(cursor.getFullYear(), cursor.getMonth(), d));

  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/50" onClick={onCancel} />

      <div className="absolute inset-x-0 bottom-0 sm:inset-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2">
        <div className="mx-auto w-full max-w-none sm:w-[92vw] sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-white p-5 shadow-2xl max-h-[85vh] overflow-y-auto">
          <div className="mb-1 text-xs font-semibold tracking-wide text-slate-500">SELECT DATE</div>
          <div className="mb-3 flex items-center justify-between">
            <div className="text-2xl font-semibold">{fmtLong(temp)}</div>
            <svg className="h-5 w-5 text-slate-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 20v-6M12 4v2m0 0H6m6 0h6"/></svg>
          </div>

          <div className="mb-2 flex items-center justify-between text-slate-700">
            <div className="font-medium">{months[cursor.getMonth()]} {cursor.getFullYear()}</div>
            <div className="flex items-center gap-2">
              <IconBtn onClick={prevMonth}><path d="M15 6l-6 6 6 6" /></IconBtn>
              <IconBtn onClick={nextMonth}><path d="M9 6l6 6-6 6" /></IconBtn>
            </div>
          </div>

          <div className="mb-2 grid grid-cols-7 gap-1 text-center text-xs text-slate-500">
            {weekdayShort.map((w)=><div key={w} className="py-1">{w}</div>)}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((d, idx) => {
              if (!d) return <div key={`e${idx}`} />;
              const disabled = isFuture(d);
              const selected = isSameDay(d, temp);
              const baseDay = "h-10 rounded-full text-sm border transition-colors";
              return (
                <button
                  key={idx}
                  disabled={disabled}
                  onClick={()=> setTemp(d)}
                  className={[
                    baseDay,
                    disabled
                      ? "bg-slate-100 text-slate-300 border-slate-200 cursor-not-allowed"
                      : selected
                      ? "bg-blue-600 text-white border-blue-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  ].join(" ")}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>

          <div className="mt-5 flex items-center justify-end gap-4 text-sm">
            <button onClick={onCancel} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-slate-700 hover:bg-slate-100">Cancel</button>
            <button onClick={()=>onOk(temp)} className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700">OK</button>
          </div>
        </div>
      </div>
    </div>
  );
}
function IconBtn({ children, onClick }) {
  return (
    <button
      onClick={onClick}
      className="grid h-8 w-8 place-items-center rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
        {children}
      </svg>
    </button>
  );
}

/* ---------------------- tabs for Settings (white cards) ---------------------- */
function SettingsTabs({ settingsTab, setSettingsTab }) {
  const baseBtn = "flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium border transition bg-white text-slate-700 hover:bg-slate-50";
  return (
    <div className="mb-3 flex items-center gap-2 overflow-x-auto rounded-xl border border-slate-200 bg-slate-50 p-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <button
        onClick={() => setSettingsTab("agencies")}
        className={[baseBtn, settingsTab === "agencies" ? "ring-1 ring-blue-300" : ""].join(" ")}
      >
        <BuildingIcon className="h-4 w-4" />
        Agencies
      </button>

      <button
        onClick={() => setSettingsTab("subagents")}
        className={[baseBtn, settingsTab === "subagents" ? "ring-1 ring-blue-300" : ""].join(" ")}
      >
        <UsersIcon className="h-4 w-4" />
        Sub-Agents
      </button>

      <button
        onClick={() => setSettingsTab("commissions")}
        className={[baseBtn, settingsTab === "commissions" ? "ring-1 ring-blue-300" : ""].join(" ")}
      >
        <PercentIcon className="h-4 w-4" />
        % Commissions
      </button>
    </div>
  );
}

/* ---------------------------------- icons --------------------------------- */
function AppIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}
function DiskIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M4 4h11l5 5v11H4z" />
      <path d="M12 4v5h5" />
      <rect x="6" y="13" width="12" height="7" rx="1" />
    </svg>
  );
}
function CalcIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M8 10h8M8 14h8M8 18h8" />
    </svg>
  );
}
function TrashIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M3 6h18" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}
function SettingsIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V22a2 2 0 1 1-4 0v-.07a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H2a2 2 0 1 1 0-4h.07a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H8a1.65 1.65 0 0 0 1-1.51V2a2 2 0 1 1 4 0v.07a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V8c0 .66.39 1.26 1 1.51H22a2 2 0 1 1 0 4h-.07a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}
function BuildingIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path d="M7 7h2M7 11h2M7 15h2M11 7h2M11 11h2M11 15h2M15 7h2M15 11h2M15 15h2M3 19h18" />
    </svg>
  );
}
function UsersIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}
function PercentIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" {...props}>
      <path d="M19 5L5 19" />
      <circle cx="7" cy="7" r="3" />
      <circle cx="17" cy="17" r="3" />
    </svg>
  );
}
