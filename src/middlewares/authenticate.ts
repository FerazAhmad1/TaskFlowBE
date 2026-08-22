import type { Request, Response, NextFunction } from "express";
import AppError from "../errors/app-error.js";
import TokenService from "../services/token.service.js";
import UserRepository from "../repositories/user.repository.js";
import OrgMemberRepository from "../repositories/org-member.repository.js";

const tokenService = new TokenService();
const userRepository = new UserRepository();
const orgMemberRepository = new OrgMemberRepository();

const authenticate = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError(401, "Authorization token is missing");
    }

    const token = authHeader.slice("Bearer ".length);

    let payload;
    try {
      payload = tokenService.verifyAccessToken(token);
    } catch {
      throw new AppError(401, "Invalid or expired token");
    }

    const user = await userRepository.findById(payload.sub);
    if (!user) {
      throw new AppError(401, "Invalid or expired token");
    }

    if (user.lastPasswordChangeAt && payload.iat) {
      const tokenIssuedAt = payload.iat * 1000;
      if (tokenIssuedAt < user.lastPasswordChangeAt.getTime()) {
        throw new AppError(401, "Token is no longer valid, please log in again");
      }
    }

    if (user.logoutTimestamp && payload.iat) {
      const tokenIssuedAt = payload.iat * 1000;
      if (tokenIssuedAt < user.logoutTimestamp.getTime()) {
        throw new AppError(401, "Token is no longer valid, please log in again");
      }
    }

    const memberships = await orgMemberRepository.findByUserId(user.id);
    const organizationIds = memberships.map((membership) => membership.organizationId);

    if (payload.organizationId && !organizationIds.includes(payload.organizationId)) {
      await userRepository.update(user.id, { logoutTimestamp: new Date() });
      throw new AppError(401, "Your session is no longer valid, please log in again");
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      organizations: organizationIds,
      ...(payload.organizationId ? { organizationId: payload.organizationId } : {}),
    };

    next();
  } catch (error) {
    next(error);
  }
};

export default authenticate;
