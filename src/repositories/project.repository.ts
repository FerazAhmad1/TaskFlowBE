import { db } from "../database/index.js";
import type { Prisma, Project } from "../generated/prisma/client.js";
import type { ListProjectsQuery } from "../schemas/project.schema.js";

class ProjectRepository {
  public create(data: Prisma.ProjectUncheckedCreateInput): Promise<Project> {
    return db.project.create({ data });
  }

  public findById(id: string): Promise<Project | null> {
    return db.project.findUnique({ where: { id } });
  }

  public findByIdInOrg(id: string, organizationId: string): Promise<Project | null> {
    return db.project.findUnique({ where: { id_organizationId: { id, organizationId } } });
  }

  public findMany(params: ListProjectsQuery & { organizationId: string }): Promise<[Project[], number]> {
    const where: Prisma.ProjectWhereInput = {
      organizationId: params.organizationId,
      ...(params.includeDeleted ? {} : { deletedAt: null }),
      ...(params.search ? { name: { contains: params.search, mode: "insensitive" } } : {}),
    };

    return Promise.all([
      db.project.findMany({
        where,
        orderBy: { [params.sortBy]: params.sortOrder },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      db.project.count({ where }),
    ]);
  }

  public update(id: string, organizationId: string, data: Prisma.ProjectUpdateInput): Promise<Project> {
    return db.project.update({ where: { id_organizationId: { id, organizationId } }, data });
  }

  public softDelete(id: string, organizationId: string): Promise<Project> {
    return db.project.update({
      where: { id_organizationId: { id, organizationId } },
      data: { deletedAt: new Date() },
    });
  }
}

export default ProjectRepository;
