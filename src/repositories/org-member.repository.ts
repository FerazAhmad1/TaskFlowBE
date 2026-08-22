import { db } from "../database/index.js";
import type { OrgMember, OrgRole } from "../generated/prisma/client.js";

class OrgMemberRepository {
  public findByUserId(userId: string): Promise<OrgMember[]> {
    return db.orgMember.findMany({ where: { userId } });
  }

  public async isMember(userId: string, organizationId: string): Promise<boolean> {
    const membership = await db.orgMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    return membership !== null;
  }

  public async findRole(userId: string, organizationId: string): Promise<OrgRole | null> {
    const membership = await db.orgMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: { role: true },
    });
    return membership?.role ?? null;
  }
}

export default OrgMemberRepository;
