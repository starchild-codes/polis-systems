import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { demoMetrics, initialDemoTasks, transitionDemoTask } from "../../src/lib/demo-workspace.js";
import { createDemoReport } from "../../src/lib/demo-report.js";

describe("public demo workflow", () => {
  it("links assignment, collector response, proof review, metrics and audit history", () => {
    const initial = initialDemoTasks()[0];
    let task = transitionDemoTask(initial, { type: "assign", collector: "Demo Collector" });
    task = transitionDemoTask(task, { type: "send" });
    assert.equal(task.status, "Awaiting response");
    task = transitionDemoTask(task, { type: "accept" });
    task = transitionDemoTask(task, { type: "submit", quantity: " 8 bags " });
    assert.equal(task.status, "Awaiting review");
    assert.equal(demoMetrics([task]).pending, 1);
    task = transitionDemoTask(task, { type: "approve" });
    assert.equal(task.status, "Approved");
    assert.equal(task.quantity, "8 bags");
    assert.equal(demoMetrics([task]).approved, 1);
    assert.equal(demoMetrics([task]).completion, 100);
    assert.match(task.history.at(-1)!, /approved/);
    assert.equal(initial.status, "Assigned", "original fixture remains untouched");
  });
  it("guards terminal decisions, duplicate sends and required rejection reasons", () => {
    const task = initialDemoTasks()[2];
    assert.equal(transitionDemoTask(task, { type: "reject", reason: " " }), task);
    const rejected = transitionDemoTask(task, {
      type: "reject",
      reason: " Before image unclear. ",
    });
    assert.equal(rejected.reason, "Before image unclear.");
    assert.equal(transitionDemoTask(rejected, { type: "approve" }), rejected);
    assert.equal(transitionDemoTask(rejected, { type: "assign", collector: "Other" }), rejected);
    const sent = transitionDemoTask(initialDemoTasks()[0], { type: "send" });
    assert.equal(transitionDemoTask(sent, { type: "send" }), sent);
    const declined = transitionDemoTask(sent, { type: "decline" });
    assert.equal(
      transitionDemoTask(declined, { type: "assign", collector: "Other" }).status,
      "Assigned",
    );
  });
  it("creates a paginated PDF with actual filtered records and stored reasons", () => {
    const rejected = transitionDemoTask(initialDemoTasks()[2], {
      type: "reject",
      reason: "Photo needs correction.",
    });
    const doc = createDemoReport(
      Array.from({ length: 50 }, (_, id) => ({ ...rejected, id, title: `Sample task ${id}` })),
      [],
      "Example workspace",
    );
    assert.ok(doc.getNumberOfPages() > 1);
    const output = doc.output();
    assert.match(output, /Photo needs correction/);
    assert.match(output, /18 bags/);
    assert.doesNotMatch(output, /186|4\.8 tonnes/);
  });
});
