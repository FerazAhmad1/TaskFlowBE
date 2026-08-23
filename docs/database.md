# Database Foreign Key Decisions

## Organizations → Members

### OrgMember.organizationId → Organization.id

- ON DELETE CASCADE
- Reason:
  When an organization is deleted, its memberships have no meaning.
  Therefore, memberships are automatically deleted.

### OrgMember.userId → User.id

- ON DELETE CASCADE
- Reason:
  If a user is permanently deleted, their organization membership
  records should also be removed.

## Projects

### Project.organizationId → Organization.id

- ON DELETE CASCADE
- Reason:
  A project belongs completely to an organization.
  If the organization is deleted, its projects should also be deleted.

## Tasks

### Task.projectId + Task.organizationId → Project.id + Project.organizationId

- ON DELETE CASCADE
- Reason:
  A task cannot exist without its project.
  Deleting a project deletes all tasks belonging to it.

### Task.organizationId + Task.reporterId → OrgMember.organizationId + OrgMember.userId

- ON DELETE RESTRICT
- Reason:
  A user cannot be removed from the organization while they
  are referenced as the reporter of a task.

## Task Assignments

### TaskAssignment.taskId + organizationId → Task.id + organizationId

- ON DELETE CASCADE
- Reason:
  An assignment has no meaning without the task.
  Deleting a task removes its assignments.

### TaskAssignment.organizationId + assigneeId

→ OrgMember.organizationId + userId

- ON DELETE RESTRICT
- Reason:
  Only organization members can be assigned to tasks.
  Prevent removing the membership while the user is still
  assigned to tasks.

## Email Jobs

### EmailJob.taskId + organizationId → Task.id + organizationId

- ON DELETE CASCADE
- Reason:
  A notification job has no meaning without the task it's about.
  Deleting a task removes its (pending or already-processed) email jobs.

  ## Comments

### Comment.taskId + organizationId → Task.id + organizationId

- ON DELETE CASCADE
- Reason:
  Comments belong to a task.
  Deleting the task deletes its comments.

### Comment.organizationId + authorId

→ OrgMember.organizationId + userId

- ON DELETE RESTRICT
- Reason:
  Only organization members can create comments.
  Prevent removing the membership while the user has comments.
