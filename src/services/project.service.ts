import ProjectRepository from "../repositories/project.repository.js";
import OrgMemberRepository from "../repositories/org-member.repository.js";
import AppError from "../errors/app-error.js";
import type { CreateProjectInput, ListProjectsQuery, UpdateProjectInput } from "../schemas/project.schema.js";

type RequestUser = { id: string; organizationId?: string };

class ProjectService {
  constructor(
    private readonly projectRepository: ProjectRepository = new ProjectRepository(),
    private readonly orgMemberRepository: OrgMemberRepository = new OrgMemberRepository(),
  ) {}

  public async list(user: RequestUser, query: ListProjectsQuery) {
    const organizationId = this.requireActiveOrg(user);
    const [data, total] = await this.projectRepository.findMany({ ...query, organizationId });
    return { data, total, page: query.page, limit: query.limit };
  }

  public async getById(user: RequestUser, id: string) {
    const organizationId = this.requireActiveOrg(user);
    return this.findActiveOrThrow(id, organizationId);
  }

  public async create(user: RequestUser, input: CreateProjectInput) {
    const organizationId = this.requireActiveOrg(user);
    await this.assertAdmin(user.id, organizationId);
    return this.projectRepository.create({
      organizationId,
      name: input.name,
      ...(input.description ? { description: input.description } : {}),
    });
  }

  public async update(user: RequestUser, id: string, input: UpdateProjectInput) {
    const organizationId = this.requireActiveOrg(user);
    await this.findActiveOrThrow(id, organizationId);
    await this.assertAdmin(user.id, organizationId);
    return this.projectRepository.update(id, organizationId, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
    });
  }

  public async remove(user: RequestUser, id: string): Promise<void> {
    const organizationId = this.requireActiveOrg(user);
    await this.findActiveOrThrow(id, organizationId);
    await this.assertAdmin(user.id, organizationId);
    await this.projectRepository.softDelete(id, organizationId);
  }

  private async findActiveOrThrow(id: string, organizationId: string) {
    const project = await this.projectRepository.findByIdInOrg(id, organizationId);
    if (!project || project.deletedAt) {
      throw new AppError(404, "Project not found");
    }
    return project;
  }

  private requireActiveOrg(user: RequestUser): string {
    if (!user.organizationId) {
      throw new AppError(403, "No active organization on this session. Please log in again.");
    }
    return user.organizationId;
  }

  private async assertAdmin(userId: string, organizationId: string): Promise<void> {
    const role = await this.orgMemberRepository.findRole(userId, organizationId);
    if (role !== "org_admin") {
      throw new AppError(403, "Only an organization admin can perform this action");
    }
  }
}

export default ProjectService;
