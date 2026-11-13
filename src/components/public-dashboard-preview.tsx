import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ClipboardCheck,
  Download,
  LayoutDashboard,
  LockKeyhole,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/brand-logo";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/demo-dialog";
import {
  DEMO_COLLECTORS,
  DEMO_ZONES,
  demoMetrics,
  initialDemoTasks,
  transitionDemoTask,
  type DemoAction,
  type DemoCollector,
  type DemoTask,
} from "@/lib/demo-workspace";

type View = "overview" | "tasks" | "review" | "collectors" | "reports" | "settings";
const navigation = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "tasks", label: "Tasks", icon: ClipboardCheck },
  { id: "review", label: "Review", icon: ShieldCheck },
  { id: "collectors", label: "Collectors", icon: Users },
  { id: "reports", label: "Reports", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
] as const;
const copy: Record<View, [string, string]> = {
  overview: ["Every cleanup, accounted for.", "Assign the work. See the proof. Report the result."],
  tasks: ["Cleanup tasks", "A clear owner and next step for every field assignment."],
  review: ["Review the evidence", "Compare the proof before counting work as complete."],
  collectors: ["Your field team", "People, zones, and workload in one place."],
  reports: [
    "From fieldwork to a clear report",
    "These figures follow the records in this sample workspace.",
  ],
  settings: ["Workspace & access", "Understand how live organizations use Polis."],
};
const inputClass =
  "min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100";

export function PublicDashboardPreview({ compact = false }: { compact?: boolean }) {
  const [view, setView] = useState<View>("overview");
  const [tasks, setTasks] = useState(initialDemoTasks);
  const [collectors, setCollectors] = useState<DemoCollector[]>(DEMO_COLLECTORS);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [zone, setZone] = useState("All zones");
  const [notice, setNotice] = useState(
    "Start with Tasks to follow an assignment all the way to a report.",
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [addCollectorOpen, setAddCollectorOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("Sample cleanup team");
  const [workspaceDraft, setWorkspaceDraft] = useState(workspaceName);
  const metrics = demoMetrics(tasks);
  const selected = tasks.find((task) => task.id === selectedId) ?? null;
  const filtered = tasks.filter(
    (task) =>
      `${task.title} ${task.collector} ${task.location} ${task.zone}`
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (status === "All statuses" || task.status === status) &&
      (zone === "All zones" || task.zone === zone),
  );
  function navigate(next: View) {
    setView(next);
    setQuery("");
    setStatus("All statuses");
    setZone("All zones");
  }
  function reset() {
    setTasks(initialDemoTasks());
    setCollectors(DEMO_COLLECTORS);
    setSelectedId(null);
    setWorkspaceName("Sample cleanup team");
    setWorkspaceDraft("Sample cleanup team");
    navigate("overview");
    setNotice("Sample workspace reset. Your previous demo changes have been cleared.");
  }
  function update(id: number, action: DemoAction) {
    setTasks((current) =>
      current.map((task) => (task.id === id ? transitionDemoTask(task, action) : task)),
    );
    setNotice(
      action.type === "send"
        ? "Assignment simulated. Try the collector’s ACCEPT or DECLINE response."
        : action.type === "submit"
          ? "Sample proof is ready. Review it, then see the updated report."
          : action.type === "approve" || action.type === "reject"
            ? "Review recorded in the demo. Overview, workload, and reports now reflect the decision."
            : "Demo task updated. Follow the next available step in its details.",
    );
  }
  async function download() {
    setDownloading(true);
    try {
      const { downloadDemoReport } = await import("@/lib/demo-report");
      downloadDemoReport(filtered, collectors, workspaceName);
      setNotice("Sample PDF downloaded with the current filtered tasks and review decisions.");
    } catch {
      setNotice("The sample report could not download. Please try again.");
    } finally {
      setDownloading(false);
    }
  }
  return (
    <div
      data-dashboard-preview="interactive"
      className={cn(
        "demo-workspace overflow-hidden rounded-2xl border border-slate-200 bg-[#f5f7fb] text-slate-800 shadow-xl shadow-slate-900/5",
        !compact && "min-h-[calc(100dvh-1rem)] sm:min-h-[calc(100dvh-2rem)]",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-blue-50 px-4 py-2.5 text-xs text-blue-950 sm:px-6">
        <span className="flex items-center gap-2">
          <LockKeyhole className="h-3.5 w-3.5 shrink-0" />
          <span>
            <strong>Interactive demo.</strong> Fictional records; resets on refresh. WhatsApp is
            simulated.
          </span>
        </span>
        <button
          onClick={reset}
          className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2 font-semibold hover:bg-blue-100"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </button>
      </div>
      <div className="flex flex-col md:flex-row">
        <aside className="flex shrink-0 flex-col bg-[#102e50] text-white md:w-52 lg:w-56">
          <div className="hidden items-center gap-2.5 border-b border-white/10 px-5 py-6 md:flex">
            <BrandLogo decorative className="h-9 w-9" />
            <div>
              <p className="font-semibold">Polis Systems</p>
              <p className="mt-0.5 text-xs text-blue-100/70">Operations platform</p>
            </div>
          </div>
          <nav
            aria-label="Demo workspace"
            className="grid grid-cols-3 gap-1 p-2 md:flex md:flex-col md:p-3"
          >
            {navigation.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => navigate(id)}
                aria-current={view === id ? "page" : undefined}
                className={cn(
                  "flex min-h-11 shrink-0 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
                  view === id
                    ? "bg-white/15 text-white"
                    : "text-blue-100/75 hover:bg-white/10 hover:text-white",
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
                {id === "review" && metrics.pending > 0 && (
                  <span className="ml-auto rounded-md bg-white/15 px-1.5 text-xs">
                    {metrics.pending}
                  </span>
                )}
              </button>
            ))}
          </nav>
          <div className="mt-auto hidden space-y-3 border-t border-white/10 px-5 py-5 md:block">
            <p className="text-xs leading-5 text-blue-100/65">
              Explore the workflow here. Live workspaces require organization approval.
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-2 text-xs font-semibold text-white hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Public website
            </Link>
            <Link to="/login" className="block text-xs font-semibold text-white hover:underline">
              Log in to your workspace
            </Link>
          </div>
        </aside>
        <div className="min-w-0 flex-1">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
            <div>
              <p className="text-sm font-semibold">{workspaceName}</p>
              <p className="mt-0.5 text-xs text-slate-500">Sample organization · Demo operator</p>
            </div>
            <Link
              to="/"
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs font-medium hover:bg-slate-50"
            >
              <ArrowLeft className="h-3 w-3" />
              Public site
            </Link>
          </header>
          <div className={cn("space-y-5 p-4 sm:p-6", !compact && "lg:p-8")}>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">
                  {copy[view][0]}
                </h2>
                <p className="mt-1.5 max-w-xl text-sm leading-6 text-slate-500">{copy[view][1]}</p>
              </div>
              {view === "tasks" && (
                <Action onClick={() => setCreateOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Create task
                </Action>
              )}
              {view === "collectors" && (
                <Action onClick={() => setAddCollectorOpen(true)}>
                  <Plus className="h-4 w-4" />
                  Add collector
                </Action>
              )}
              {view === "reports" && (
                <Action disabled={downloading} onClick={() => void download()}>
                  <Download className="h-4 w-4" />
                  {downloading ? "Preparing…" : "Download PDF"}
                </Action>
              )}
            </div>
            <p
              role="status"
              className="rounded-xl border border-blue-100 bg-blue-50/60 px-4 py-3 text-sm leading-5 text-blue-900"
            >
              {notice}
            </p>
            {view === "overview" && (
              <>
                <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                  <Metric value={metrics.active} label="Active assignments" />
                  <Metric value={metrics.pending} label="Awaiting review" />
                  <Metric value={metrics.approved} label="Verified cleanups" />
                  <Metric value={collectors.length} label="Field collectors" />
                </div>
                <Panel title="Try the complete workflow">
                  <div className="grid gap-3 sm:grid-cols-3">
                    {[
                      {
                        label: "01 · Assign the work",
                        text: "Choose a collector, then simulate the WhatsApp handoff.",
                        view: "tasks" as View,
                      },
                      {
                        label: "02 · Verify the result",
                        text: "Inspect sample proof and record an approval or rejection.",
                        view: "review" as View,
                      },
                      {
                        label: "03 · Share the report",
                        text: "Download a PDF built from the records you just changed.",
                        view: "reports" as View,
                      },
                    ].map((step) => (
                      <button
                        key={step.label}
                        onClick={() => navigate(step.view)}
                        className="group rounded-xl border border-slate-200 p-4 text-left hover:border-blue-300 hover:bg-blue-50/40"
                      >
                        <p className="text-sm font-semibold text-blue-800">{step.label}</p>
                        <p className="mt-2 text-sm leading-6 text-slate-500">{step.text}</p>
                        <ArrowRight className="mt-3 h-4 w-4 text-blue-600 transition-transform group-hover:translate-x-1" />
                      </button>
                    ))}
                  </div>
                </Panel>
                <Panel title="Recent tasks">
                  <div className="divide-y divide-slate-100">
                    {tasks.slice(0, 5).map((task) => (
                      <button
                        key={task.id}
                        onClick={() => setSelectedId(task.id)}
                        className="flex w-full flex-wrap items-center justify-between gap-3 py-3 text-left hover:bg-slate-50"
                      >
                        <div>
                          <p className="text-sm font-medium">{task.title}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            {task.collector || "Unassigned"} · {task.zone}
                          </p>
                        </div>
                        <Status value={task.status} />
                      </button>
                    ))}
                  </div>
                </Panel>
              </>
            )}
            {(view === "tasks" || view === "reports" || view === "collectors") && (
              <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <label className="flex min-w-0 flex-1 basis-48 items-center gap-2">
                  <Search className="h-4 w-4 text-slate-400" />
                  <input
                    aria-label="Search demo records"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      view === "collectors"
                        ? "Search collectors…"
                        : "Search task, location, collector…"
                    }
                    className={inputClass}
                  />
                </label>
                <select
                  aria-label="Filter by zone"
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  className={cn(inputClass, "w-auto")}
                >
                  <option>All zones</option>
                  {DEMO_ZONES.map((item) => (
                    <option key={item}>{item}</option>
                  ))}
                </select>
                {view !== "collectors" && (
                  <select
                    aria-label="Filter by status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    className={cn(inputClass, "w-auto")}
                  >
                    <option>All statuses</option>
                    {[
                      "Draft",
                      "Assigned",
                      "Awaiting response",
                      "In progress",
                      "Awaiting review",
                      "Approved",
                      "Rejected",
                      "Declined",
                    ].map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                )}
                {(query || zone !== "All zones" || status !== "All statuses") && (
                  <Action
                    secondary
                    onClick={() => {
                      setQuery("");
                      setStatus("All statuses");
                      setZone("All zones");
                    }}
                  >
                    Clear filters
                  </Action>
                )}
              </div>
            )}
            {view === "tasks" && (
              <Panel title={`${filtered.length} tasks`}>
                <TaskTable tasks={filtered} onSelect={setSelectedId} />
              </Panel>
            )}
            {view === "review" && (
              <Panel title={`${metrics.pending} submissions waiting for review`}>
                <p className="mb-4 text-sm leading-6 text-slate-500">
                  Select a submission to compare its sample evidence. Decisions also update the
                  task, activity trail, and report.
                </p>
                {tasks
                  .filter((task) =>
                    ["Awaiting review", "Approved", "Rejected"].includes(task.status),
                  )
                  .map((task) => (
                    <button
                      key={task.id}
                      onClick={() => setSelectedId(task.id)}
                      className="mb-2 flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 text-left hover:border-blue-300"
                    >
                      <div>
                        <p className="text-sm font-semibold">{task.title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {task.collector} · {task.quantity || "Quantity pending"}
                        </p>
                      </div>
                      <Status value={task.status} />
                    </button>
                  ))}
                {metrics.pending === 0 && (
                  <p className="mt-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
                    All current submissions have been reviewed. Submit sample proof from an
                    in-progress task to try another.
                  </p>
                )}
              </Panel>
            )}
            {view === "collectors" && (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {collectors
                  .filter(
                    (person) =>
                      `${person.name} ${person.zone}`
                        .toLowerCase()
                        .includes(query.trim().toLowerCase()) &&
                      (zone === "All zones" || person.zone === zone),
                  )
                  .map((person) => {
                    const assigned = tasks.filter((task) => task.collector === person.name);
                    return (
                      <Panel key={person.name} title={person.name}>
                        <p className="text-sm text-slate-500">
                          {person.zone} zone · Active collector
                        </p>
                        <dl className="mt-4 grid grid-cols-2 gap-3">
                          <div>
                            <dt className="text-xs text-slate-500">Current workload</dt>
                            <dd className="mt-1 text-xl font-semibold">
                              {
                                assigned.filter(
                                  (task) =>
                                    !["Approved", "Rejected", "Declined"].includes(task.status),
                                ).length
                              }
                            </dd>
                          </div>
                          <div>
                            <dt className="text-xs text-slate-500">Verified tasks</dt>
                            <dd className="mt-1 text-xl font-semibold">
                              {assigned.filter((task) => task.status === "Approved").length}
                            </dd>
                          </div>
                        </dl>
                      </Panel>
                    );
                  })}
              </div>
            )}
            {view === "reports" && (
              <>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <Metric label="Tasks in report" value={filtered.length} />
                  <Metric label="Awaiting review" value={demoMetrics(filtered).pending} />
                  <Metric label="Verified tasks" value={demoMetrics(filtered).approved} />
                  <Metric
                    label="Approval completion"
                    value={`${demoMetrics(filtered).completion}%`}
                  />
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <Panel title="Verified tasks by zone">
                    <div className="space-y-4">
                      {DEMO_ZONES.map((item) => {
                        const count = filtered.filter(
                          (task) => task.zone === item && task.status === "Approved",
                        ).length;
                        return (
                          <div
                            key={item}
                            className="grid grid-cols-[4rem_1fr_2rem] items-center gap-3 text-sm"
                          >
                            <span>{item}</span>
                            <div className="h-2.5 rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-blue-600"
                                style={{
                                  width: `${(count / Math.max(1, demoMetrics(filtered).approved)) * 100}%`,
                                }}
                              />
                            </div>
                            <span>{count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </Panel>
                  <Panel title="Evidence before impact">
                    <p className="text-sm leading-7 text-slate-600">
                      Only approved tasks count as verified cleanups. Collector-reported quantities
                      retain their original units, such as bags; this demo does not convert them
                      into a tonnage figure.
                    </p>
                    <p className="mt-3 text-sm leading-7 text-slate-600">
                      The PDF includes the filtered tasks, collector assignments, reported
                      quantities, and review reasons.
                    </p>
                  </Panel>
                </div>
                <Panel title="Report register">
                  <TaskTable tasks={filtered} onSelect={setSelectedId} />
                </Panel>
              </>
            )}
            {view === "settings" && (
              <Panel title="Sample workspace preferences">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    setWorkspaceName(workspaceDraft.trim() || "Sample cleanup team");
                    setNotice("Demo workspace name updated for this session and its PDF reports.");
                  }}
                  className="max-w-lg space-y-4"
                >
                  <Field label="Demo workspace name">
                    <input
                      required
                      pattern=".*\S.*"
                      maxLength={80}
                      className={inputClass}
                      value={workspaceDraft}
                      onChange={(e) => setWorkspaceDraft(e.target.value)}
                    />
                  </Field>
                  <Action submit>Save demo name</Action>
                </form>
                <div className="mt-6 border-t border-slate-100 pt-5 text-sm leading-7 text-slate-600">
                  <p>
                    <strong className="text-slate-900">Live access:</strong> new accounts need
                    approval before they can use their organization’s records.
                  </p>
                  <p className="mt-2">
                    <strong className="text-slate-900">Collector channel:</strong> the live WhatsApp
                    workflow supports task acceptance, photo proof, waste details, and review
                    outcome messages, subject to sender and template setup.
                  </p>
                  <p className="mt-2">
                    <strong className="text-slate-900">Public demo:</strong> sample changes stay in
                    this page until refresh. No WhatsApp messages are sent.
                  </p>
                </div>
              </Panel>
            )}
          </div>
        </div>
      </div>
      <Dialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          {selected && (
            <TaskDetails
              key={selected.id}
              task={selected}
              collectors={collectors}
              onAction={(action) => update(selected.id, action)}
            />
          )}
        </DialogContent>
      </Dialog>
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <CreateTask
            collectors={collectors}
            onSave={(task) => {
              setTasks((current) => [
                { ...task, id: Math.max(...current.map((item) => item.id), 0) + 1 },
                ...current,
              ]);
              setCreateOpen(false);
              navigate("tasks");
              setNotice(
                "Task created. Open its details to assign and simulate the field workflow.",
              );
            }}
          />
        </DialogContent>
      </Dialog>
      <Dialog open={addCollectorOpen} onOpenChange={setAddCollectorOpen}>
        <DialogContent>
          <CollectorForm
            onSave={(person) => {
              if (
                collectors.some(
                  (existing) => existing.name.toLowerCase() === person.name.toLowerCase(),
                )
              ) {
                setNotice("A demo collector with that name already exists.");
                return;
              }
              setCollectors((current) => [...current, person]);
              setAddCollectorOpen(false);
              setNotice("Demo collector added and available in task assignment.");
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TaskTable({ tasks, onSelect }: { tasks: DemoTask[]; onSelect: (id: number) => void }) {
  if (!tasks.length)
    return (
      <p className="py-8 text-center text-sm text-slate-500">
        No tasks match these filters. Clear them to see all records.
      </p>
    );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[630px] text-left text-sm">
        <thead className="border-b border-slate-200 text-xs text-slate-500">
          <tr>
            {["Task / location", "Status", "Priority", "Collector", "Details"].map((label) => (
              <th key={label} scope="col" className="px-3 py-3 font-medium">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {tasks.map((task) => (
            <tr key={task.id}>
              <td className="max-w-64 px-3 py-4">
                <p className="font-medium">{task.title}</p>
                <p className="mt-1 text-xs text-slate-500">
                  {task.location} · {task.zone}
                </p>
              </td>
              <td className="px-3 py-4">
                <Status value={task.status} />
              </td>
              <td className="px-3 py-4">{task.priority}</td>
              <td className="px-3 py-4">{task.collector || "Unassigned"}</td>
              <td className="px-3 py-4">
                <button
                  onClick={() => onSelect(task.id)}
                  aria-label={`Open ${task.title}`}
                  className="min-h-10 rounded-lg px-3 text-sm font-semibold text-blue-700 hover:bg-blue-50"
                >
                  Open →
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TaskDetails({
  task,
  collectors,
  onAction,
}: {
  task: DemoTask;
  collectors: DemoCollector[];
  onAction: (action: DemoAction) => void;
}) {
  const [quantity, setQuantity] = useState("8 bags");
  const [reason, setReason] = useState("");
  const [assignee, setAssignee] = useState(task.collector || collectors[0]?.name || "");
  return (
    <>
      <DialogHeader>
        <DialogTitle className="pr-6 leading-7">{task.title}</DialogTitle>
        <DialogDescription>
          {task.location} · {task.zone} zone · Fictional demo task
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-5">
        <Status value={task.status} />
        <p className="text-sm text-slate-600">
          Collector: <strong>{task.collector || "Unassigned"}</strong> · {task.waste}
        </p>
        {["Draft", "Assigned", "Declined"].includes(task.status) && (
          <div className="space-y-3 rounded-xl border border-slate-200 p-4">
            <Field label="Assign or reassign collector">
              <select
                className={inputClass}
                value={assignee}
                onChange={(e) => setAssignee(e.target.value)}
              >
                {collectors.map((person) => (
                  <option key={person.name}>{person.name}</option>
                ))}
              </select>
            </Field>
            <div className="flex flex-wrap gap-2">
              <Action secondary onClick={() => onAction({ type: "assign", collector: assignee })}>
                Save assignment
              </Action>
              {task.status === "Assigned" && (
                <Action onClick={() => onAction({ type: "send" })}>
                  <MessageCircle className="h-4 w-4" />
                  Simulate WhatsApp send
                </Action>
              )}
            </div>
          </div>
        )}
        {task.status === "Awaiting response" && (
          <Panel title="Collector’s WhatsApp view">
            <p className="mb-4 text-sm leading-6 text-slate-600">
              Polis task assignment: {task.title}. Reply ACCEPT or DECLINE. These buttons simulate
              the collector response.
            </p>
            <div className="flex gap-2">
              <Action onClick={() => onAction({ type: "accept" })}>ACCEPT</Action>
              <Action secondary onClick={() => onAction({ type: "decline" })}>
                DECLINE
              </Action>
            </div>
          </Panel>
        )}
        {task.status === "In progress" && (
          <Panel title="Collector proof submission">
            <p className="mb-4 text-sm leading-6 text-slate-600">
              Use the supplied sample before-and-after proof to demonstrate the field submission.
              Enter a quantity with its unit.
            </p>
            <Field label="Reported quantity">
              <input
                className={inputClass}
                maxLength={80}
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
              />
            </Field>
            <div className="mt-3">
              <Action
                disabled={!quantity.trim()}
                onClick={() => onAction({ type: "submit", quantity })}
              >
                Submit sample proof
              </Action>
            </div>
          </Panel>
        )}
        {["Awaiting review", "Approved", "Rejected"].includes(task.status) && (
          <>
            <figure>
              <img
                src="/cleanup-before-after.svg"
                alt="Illustrative cleanup example, waste before collection on the left and a cleared site after collection on the right"
                className="max-h-72 w-full rounded-xl border border-slate-200 object-contain bg-slate-50"
              />
              <figcaption className="mt-2 text-xs text-slate-500">
                Sample evidence supplied for the demo; not proof of a live Polis cleanup.
              </figcaption>
            </figure>
            <p className="text-sm">
              <strong>Reported quantity:</strong> {task.quantity}
            </p>
            {task.status === "Awaiting review" && (
              <>
                <Field label="Rejection reason (required only when rejecting)">
                  <textarea
                    className={inputClass}
                    maxLength={500}
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Explain what needs to be corrected…"
                  />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Action onClick={() => onAction({ type: "approve" })}>
                    <CheckCircle2 className="h-4 w-4" />
                    Approve proof
                  </Action>
                  <Action
                    secondary
                    disabled={!reason.trim()}
                    onClick={() => onAction({ type: "reject", reason })}
                  >
                    Reject with reason
                  </Action>
                </div>
              </>
            )}
            {task.reason && (
              <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-900">
                Rejection reason: {task.reason}
              </p>
            )}
          </>
        )}
        <div className="border-t border-slate-200 pt-4">
          <h3 className="text-sm font-semibold">Activity trail</h3>
          <ol className="mt-3 space-y-2">
            {task.history.map((event, index) => (
              <li key={`${index}-${event}`} className="flex gap-2 text-sm text-slate-500">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-blue-500" />
                {event}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  );
}
function CreateTask({
  collectors,
  onSave,
}: {
  collectors: DemoCollector[];
  onSave: (task: Omit<DemoTask, "id">) => void;
}) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const collector = String(data.get("collector") || "");
    onSave({
      title: String(data.get("title")).trim(),
      location: String(data.get("location")).trim(),
      zone: String(data.get("zone")),
      collector,
      priority: String(data.get("priority")),
      waste: String(data.get("waste")),
      status: collector ? "Assigned" : "Draft",
      quantity: "",
      reason: "",
      history: ["Demo task created", ...(collector ? [`Assigned to ${collector}`] : [])],
    });
  }
  return (
    <>
      <DialogHeader>
        <DialogTitle>Create a cleanup task</DialogTitle>
        <DialogDescription>Try a fictional assignment. Changes reset on refresh.</DialogDescription>
      </DialogHeader>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Task title">
          <input
            name="title"
            required
            pattern=".*\S.*"
            maxLength={120}
            className={inputClass}
            placeholder="e.g. Community park cleanup"
          />
        </Field>
        <Field label="Location">
          <input
            name="location"
            required
            pattern=".*\S.*"
            maxLength={180}
            className={inputClass}
            placeholder="e.g. Lakeside Park entrance"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Zone">
            <select name="zone" className={inputClass}>
              {DEMO_ZONES.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
          <Field label="Priority">
            <select name="priority" className={inputClass} defaultValue="Medium">
              {["Low", "Medium", "High", "Urgent"].map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Waste category">
          <select name="waste" className={inputClass}>
            {["Mixed waste", "Plastic", "Organic", "Construction debris"].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Field label="Collector">
          <select name="collector" className={inputClass}>
            <option value="">Assign later</option>
            {collectors.map((person) => (
              <option key={person.name}>{person.name}</option>
            ))}
          </select>
        </Field>
        <Action submit>Create demo task</Action>
      </form>
    </>
  );
}
function CollectorForm({ onSave }: { onSave: (person: DemoCollector) => void }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>Add a demo collector</DialogTitle>
        <DialogDescription>
          Use a fictional name. No phone number or personal details are needed.
        </DialogDescription>
      </DialogHeader>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          onSave({ name: String(data.get("name")).trim(), zone: String(data.get("zone")) });
        }}
      >
        <Field label="Fictional collector name">
          <input name="name" required pattern=".*\S.*" maxLength={70} className={inputClass} />
        </Field>
        <Field label="Zone">
          <select name="zone" className={inputClass}>
            {DEMO_ZONES.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </Field>
        <Action submit>Add demo collector</Action>
      </form>
    </>
  );
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-2 text-sm font-medium text-slate-700">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm shadow-slate-900/[0.02] sm:p-5">
      <h3 className="mb-4 text-sm font-semibold text-slate-900">{title}</h3>
      {children}
    </section>
  );
}
function Metric({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-950">{value}</p>
    </div>
  );
}
function Status({ value }: { value: string }) {
  return (
    <span
      className={cn(
        "inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium",
        value === "Approved"
          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
          : value === "Rejected" || value === "Declined"
            ? "border-rose-200 bg-rose-50 text-rose-800"
            : value === "Awaiting review"
              ? "border-violet-200 bg-violet-50 text-violet-800"
              : "border-blue-200 bg-blue-50 text-blue-800",
      )}
    >
      {value}
    </span>
  );
}
function Action({
  onClick,
  submit,
  disabled,
  secondary,
  children,
}: {
  onClick?: () => void;
  submit?: boolean;
  disabled?: boolean;
  secondary?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type={submit ? "submit" : "button"}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45",
        secondary
          ? "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          : "bg-blue-700 text-white hover:bg-blue-800",
      )}
    >
      {children}
    </button>
  );
}
