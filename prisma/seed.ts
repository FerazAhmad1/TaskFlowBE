import "dotenv/config";
import bcrypt from "bcrypt";
import { db } from "../src/database/index.js";

const SALT_ROUNDS = 12;
const DEMO_PASSWORD = "DemoPass123";

async function wipe(): Promise<void> {
  // FK-safe order: children before parents.
  await db.comment.deleteMany();
  await db.emailJob.deleteMany();
  await db.taskAssignment.deleteMany();
  await db.task.deleteMany();
  await db.project.deleteMany();
  await db.orgMember.deleteMany();
  await db.organization.deleteMany();
  await db.user.deleteMany();
}

async function main(): Promise<void> {
  console.log("Wiping existing data...");
  await wipe();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, SALT_ROUNDS);

  console.log("Creating users...");
  const [alex, sam, jordan, priya, chris] = await Promise.all(
    [
      { name: "Alex Morgan", email: "alex@taskflow.dev" },
      { name: "Sam Rivera", email: "sam@taskflow.dev" },
      { name: "Jordan Lee", email: "jordan@taskflow.dev" },
      { name: "Priya Nandan", email: "priya@taskflow.dev" },
      { name: "Chris Okafor", email: "chris@taskflow.dev" },
    ].map((u) => db.user.create({ data: { ...u, passwordHash } })),
  );

  console.log("Creating organizations...");
  const taskflowCo = await db.organization.create({ data: { name: "TaskFlow Demo Co." } });
  const nimbus = await db.organization.create({ data: { name: "Nimbus Analytics" } });

  console.log("Creating org memberships...");
  await db.orgMember.createMany({
    data: [
      { organizationId: taskflowCo.id, userId: alex.id, role: "org_admin" },
      { organizationId: taskflowCo.id, userId: sam.id, role: "member" },
      { organizationId: taskflowCo.id, userId: jordan.id, role: "member" },
      { organizationId: nimbus.id, userId: priya.id, role: "org_admin" },
      { organizationId: nimbus.id, userId: chris.id, role: "member" },
    ],
  });

  console.log("Creating projects...");
  const productLaunch = await db.project.create({
    data: {
      organizationId: taskflowCo.id,
      name: "Q1 Product Launch",
      description: "Everything needed to ship the Q1 release.",
    },
  });
  const mobileRevamp = await db.project.create({
    data: {
      organizationId: taskflowCo.id,
      name: "Mobile App Revamp",
      description: "Rebuilding the mobile app on React Native.",
    },
  });
  const dataPipeline = await db.project.create({
    data: {
      organizationId: nimbus.id,
      name: "Data Pipeline Migration",
      description: "Moving batch ETL jobs onto Airflow.",
    },
  });
  const analyticsDashboard = await db.project.create({
    data: {
      organizationId: nimbus.id,
      name: "Customer Analytics Dashboard",
      description: "Self-serve cohort and retention reporting for customers.",
    },
  });

  console.log("Creating tasks...");
  type TaskSeed = {
    project: { id: string; organizationId: string };
    reporterId: string;
    title: string;
    description: string;
    priority: "low" | "medium" | "high" | "urgent";
    status: "todo" | "in_progress" | "review" | "done";
    assigneeId?: string;
  };

  const taskSeeds: TaskSeed[] = [
    // Q1 Product Launch
    {
      project: productLaunch,
      reporterId: alex.id,
      title: "Design new landing page",
      description: "Mockups + responsive layout for the launch page.",
      priority: "high",
      status: "in_progress",
      assigneeId: sam.id,
    },
    {
      project: productLaunch,
      reporterId: alex.id,
      title: "Implement payment integration",
      description: "Stripe checkout for the new pricing tiers.",
      priority: "urgent",
      status: "todo",
      assigneeId: jordan.id,
    },
    {
      project: productLaunch,
      reporterId: alex.id,
      title: "Write API documentation",
      description: "Cover all public endpoints with examples.",
      priority: "low",
      status: "review",
      assigneeId: sam.id,
    },
    {
      project: productLaunch,
      reporterId: sam.id,
      title: "Fix mobile navigation bug",
      description: "Hamburger menu doesn't close on link tap (iOS Safari).",
      priority: "medium",
      status: "todo",
    },
    // Mobile App Revamp
    {
      project: mobileRevamp,
      reporterId: alex.id,
      title: "Set up CI/CD pipeline",
      description: "Automate build, test, and deploy on push to main.",
      priority: "medium",
      status: "in_progress",
      assigneeId: jordan.id,
    },
    {
      project: mobileRevamp,
      reporterId: alex.id,
      title: "Migrate to React Native 0.75",
      description: "Upgrade path and breaking-change audit.",
      priority: "high",
      status: "todo",
      assigneeId: sam.id,
    },
    {
      project: mobileRevamp,
      reporterId: jordan.id,
      title: "Add push notifications",
      description: "Task assignment and due-date reminder pushes.",
      priority: "medium",
      status: "done",
      assigneeId: jordan.id,
    },
    // Data Pipeline Migration
    {
      project: dataPipeline,
      reporterId: priya.id,
      title: "Migrate ETL jobs to Airflow",
      description: "Port the nightly batch jobs off cron.",
      priority: "urgent",
      status: "in_progress",
      assigneeId: chris.id,
    },
    {
      project: dataPipeline,
      reporterId: priya.id,
      title: "Set up data quality checks",
      description: "Row-count and null-rate assertions on key tables.",
      priority: "high",
      status: "todo",
      assigneeId: chris.id,
    },
    {
      project: dataPipeline,
      reporterId: chris.id,
      title: "Decommission legacy warehouse",
      description: "Final cutover once Airflow jobs are verified.",
      priority: "low",
      status: "todo",
    },
    // Customer Analytics Dashboard
    {
      project: analyticsDashboard,
      reporterId: priya.id,
      title: "Build cohort retention chart",
      description: "Weekly cohort retention curve, exportable as CSV.",
      priority: "medium",
      status: "review",
      assigneeId: chris.id,
    },
    {
      project: analyticsDashboard,
      reporterId: priya.id,
      title: "Add CSV export",
      description: "Export any dashboard table to CSV.",
      priority: "low",
      status: "done",
      assigneeId: priya.id,
    },
    {
      project: analyticsDashboard,
      reporterId: chris.id,
      title: "Fix timezone bug in date filters",
      description: "Date range filters use browser TZ instead of account TZ.",
      priority: "high",
      status: "todo",
    },
  ];

  const createdTasks: Record<string, { id: string; organizationId: string }> = {};
  for (const seed of taskSeeds) {
    const task = await db.task.create({
      data: {
        projectId: seed.project.id,
        organizationId: seed.project.organizationId,
        reporterId: seed.reporterId,
        title: seed.title,
        description: seed.description,
        priority: seed.priority,
        status: seed.status,
      },
    });
    createdTasks[seed.title] = task;
    if (seed.assigneeId) {
      await db.taskAssignment.create({
        data: { taskId: task.id, organizationId: task.organizationId, assigneeId: seed.assigneeId },
      });
    }
  }

  console.log("Creating comments...");
  const landingPageTask = createdTasks["Design new landing page"]!;
  const alexComment = await db.comment.create({
    data: {
      taskId: landingPageTask.id,
      organizationId: landingPageTask.organizationId,
      authorId: alex.id,
      content: "Please use the new brand palette from the design system — see #brand-guidelines.",
    },
  });
  await db.comment.create({
    data: {
      taskId: landingPageTask.id,
      organizationId: landingPageTask.organizationId,
      authorId: sam.id,
      content: "Got it, updating now.",
      parentCommentId: alexComment.id,
    },
  });

  const paymentTask = createdTasks["Implement payment integration"]!;
  await db.comment.create({
    data: {
      taskId: paymentTask.id,
      organizationId: paymentTask.organizationId,
      authorId: jordan.id,
      content: "Blocked on Stripe API keys from finance — pinged them today.",
    },
  });

  const etlTask = createdTasks["Migrate ETL jobs to Airflow"]!;
  const priyaComment = await db.comment.create({
    data: {
      taskId: etlTask.id,
      organizationId: etlTask.organizationId,
      authorId: priya.id,
      content: "Let's pair on the DAG structure Thursday.",
    },
  });
  await db.comment.create({
    data: {
      taskId: etlTask.id,
      organizationId: etlTask.organizationId,
      authorId: chris.id,
      content: "Sounds good, I'll bring the current cron schedule for reference.",
      parentCommentId: priyaComment.id,
    },
  });

  const taskCount = await db.task.count();
  const assignmentCount = await db.taskAssignment.count();
  const commentCount = await db.comment.count();

  console.log("\nSeed complete.");
  console.log(`  Organizations: 2 (TaskFlow Demo Co., Nimbus Analytics)`);
  console.log(`  Users: 5 (password for all: "${DEMO_PASSWORD}")`);
  console.log(`  Projects: 4`);
  console.log(`  Tasks: ${taskCount}`);
  console.log(`  Assignments: ${assignmentCount}`);
  console.log(`  Comments: ${commentCount}`);
  console.log("\n  Login as:");
  console.log("    alex@taskflow.dev   (org_admin, TaskFlow Demo Co.)");
  console.log("    sam@taskflow.dev    (member,    TaskFlow Demo Co.)");
  console.log("    jordan@taskflow.dev (member,    TaskFlow Demo Co.)");
  console.log("    priya@taskflow.dev  (org_admin, Nimbus Analytics)");
  console.log("    chris@taskflow.dev  (member,    Nimbus Analytics)");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.$disconnect();
  });
