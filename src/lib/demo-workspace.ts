// Public, fictional records. This module deliberately has no server or auth dependencies.
export const DEMO_ZONES = ["North", "South", "East", "West", "Central"] as const;
export type DemoStatus =
  | "Draft"
  | "Assigned"
  | "Awaiting response"
  | "In progress"
  | "Awaiting review"
  | "Approved"
  | "Rejected"
  | "Declined";
export interface DemoTask {
  id: number;
  title: string;
  location: string;
  zone: string;
  collector: string;
  priority: string;
  status: DemoStatus;
  waste: string;
  quantity: string;
  reason: string;
  history: string[];
}
export interface DemoCollector {
  name: string;
  zone: string;
}
export const DEMO_COLLECTORS: DemoCollector[] = [
  { name: "Maya Thompson", zone: "North" },
  { name: "Jordan Lee", zone: "Central" },
  { name: "Sam Rivera", zone: "East" },
  { name: "Taylor Morgan", zone: "West" },
];
export function initialDemoTasks(): DemoTask[] {
  return [
    {
      id: 1,
      title: "Lakeside Park cleanup",
      location: "Park entrance, Ward 12",
      zone: "North",
      collector: "Maya Thompson",
      priority: "High",
      status: "Assigned",
      waste: "Mixed waste",
      quantity: "",
      reason: "",
      history: ["Task created", "Assigned to Maya Thompson"],
    },
    {
      id: 2,
      title: "Market recycling pickup",
      location: "Market Street",
      zone: "Central",
      collector: "Jordan Lee",
      priority: "Medium",
      status: "In progress",
      waste: "Plastic",
      quantity: "",
      reason: "",
      history: ["Assignment sent", "Collector accepted"],
    },
    {
      id: 3,
      title: "Canal-side plastic cleanup",
      location: "Riverwalk",
      zone: "East",
      collector: "Sam Rivera",
      priority: "High",
      status: "Awaiting review",
      waste: "Plastic",
      quantity: "18 bags",
      reason: "",
      history: ["Collector accepted", "Before and after proof submitted"],
    },
    {
      id: 4,
      title: "Community garden waste removal",
      location: "Oak Avenue",
      zone: "West",
      collector: "Taylor Morgan",
      priority: "Low",
      status: "Approved",
      waste: "Organic",
      quantity: "6 bags",
      reason: "",
      history: ["Before and after proof submitted", "Proof approved by demo operator"],
    },
  ];
}
export type DemoAction =
  | { type: "assign"; collector: string }
  | { type: "send" }
  | { type: "accept" }
  | { type: "decline" }
  | { type: "submit"; quantity: string }
  | { type: "approve" }
  | { type: "reject"; reason: string };

export function transitionDemoTask(task: DemoTask, action: DemoAction): DemoTask {
  const change = (patch: Partial<DemoTask>, event: string) => ({
    ...task,
    ...patch,
    history: [...task.history, event],
  });
  switch (action.type) {
    case "assign":
      if (!["Draft", "Assigned", "Declined"].includes(task.status) || !action.collector.trim())
        return task;
      return change(
        { collector: action.collector, status: "Assigned" },
        `Assigned to ${action.collector}`,
      );
    case "send":
      return task.status === "Assigned" && task.collector
        ? change({ status: "Awaiting response" }, "WhatsApp assignment simulated")
        : task;
    case "accept":
      return task.status === "Awaiting response"
        ? change({ status: "In progress" }, "Collector accepted")
        : task;
    case "decline":
      return task.status === "Awaiting response"
        ? change({ status: "Declined" }, "Collector declined; reassignment needed")
        : task;
    case "submit":
      return task.status === "In progress" && action.quantity.trim()
        ? change(
            { status: "Awaiting review", quantity: action.quantity.trim() },
            "Sample before and after proof submitted",
          )
        : task;
    case "approve":
      return task.status === "Awaiting review"
        ? change(
            { status: "Approved" },
            "Proof approved by demo operator; outcome notification simulated",
          )
        : task;
    case "reject":
      return task.status === "Awaiting review" &&
        action.reason.trim() &&
        action.reason.trim().length <= 500
        ? change(
            { status: "Rejected", reason: action.reason.trim() },
            "Proof rejected; reason included in simulated outcome notification",
          )
        : task;
  }
}
export function demoMetrics(tasks: DemoTask[]) {
  const approved = tasks.filter((task) => task.status === "Approved").length;
  return {
    total: tasks.length,
    active: tasks.filter((task) =>
      ["Assigned", "Awaiting response", "In progress"].includes(task.status),
    ).length,
    pending: tasks.filter((task) => task.status === "Awaiting review").length,
    approved,
    completion: tasks.length ? Math.round((approved / tasks.length) * 100) : 0,
  };
}
