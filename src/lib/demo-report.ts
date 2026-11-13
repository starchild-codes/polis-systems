import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { demoMetrics, type DemoCollector, type DemoTask } from "./demo-workspace";

export function createDemoReport(
  tasks: DemoTask[],
  collectors: DemoCollector[],
  workspaceName: string,
) {
  const doc = new jsPDF();
  const metrics = demoMetrics(tasks);
  doc.setFillColor(20, 93, 174);
  doc.rect(0, 0, 210, 34, "F");
  doc.setTextColor(255);
  doc.setFontSize(20);
  doc.text("POLIS SYSTEMS", 14, 15);
  doc.setFontSize(10);
  doc.text("Sample operations report | Fictional demo data", 14, 25);
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(12);
  doc.text(doc.splitTextToSize(workspaceName, 180), 14, 46);
  autoTable(doc, {
    startY: 60,
    head: [["Tasks in report", "Awaiting review", "Verified tasks", "Collectors"]],
    body: [[metrics.total, metrics.pending, metrics.approved, collectors.length]],
    theme: "grid",
    headStyles: { fillColor: [20, 93, 174] },
    styles: { fontSize: 10, cellPadding: 4 },
  });
  doc.setFontSize(10);
  doc.text("Task register - matches the current demo filters", 14, 94);
  autoTable(doc, {
    startY: 100,
    head: [["Task / location", "Status", "Collector", "Waste / quantity", "Review reason"]],
    body: tasks.length
      ? tasks.map((task) => [
          `${task.title}\n${task.location} - ${task.zone}`,
          task.status,
          task.collector || "Unassigned",
          `${task.waste}\n${task.quantity || "Not reported"}`,
          task.reason || "-",
        ])
      : [["No tasks match the selected filters", "-", "-", "-", "-"]],
    headStyles: { fillColor: [20, 93, 174] },
    styles: { fontSize: 8, cellPadding: 3, overflow: "linebreak" },
    columnStyles: {
      0: { cellWidth: 52 },
      1: { cellWidth: 27 },
      2: { cellWidth: 30 },
      3: { cellWidth: 32 },
      4: { cellWidth: 41 },
    },
    margin: { left: 14, right: 14, bottom: 24 },
  });
  const count = doc.getNumberOfPages();
  for (let page = 1; page <= count; page++) {
    doc.setPage(page);
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.text(
      "Illustrative records only. Reported units are preserved; no conversion to tonnage.",
      14,
      282,
    );
    doc.text(`Polis Systems | Page ${page} of ${count}`, 14, 289);
  }
  return doc;
}

export function downloadDemoReport(
  tasks: DemoTask[],
  collectors: DemoCollector[],
  workspaceName: string,
) {
  createDemoReport(tasks, collectors, workspaceName).save("polis-systems-demo-report.pdf");
}
