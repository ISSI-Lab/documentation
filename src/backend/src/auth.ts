import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { pool } from './db';
import { User, UserType, OrganizationRole, TeamRole } from './models';

const JWT_SECRET = process.env.JWT_SECRET || 'docforge-jwt-secret-key-2026-prod';

export interface AuthPayload {
  id: string;
  username: string;
  email: string;
  name: string;
  user_type: UserType;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthPayload;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function generateToken(user: User | AuthPayload): string {
  const payload: AuthPayload = {
    id: user.id,
    username: user.username,
    email: user.email,
    name: user.name,
    user_type: user.user_type,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token: string): AuthPayload | null {
  try {
    return jwt.verify(token, JWT_SECRET) as AuthPayload;
  } catch {
    return null;
  }
}

export function extractBearerOrQueryToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.substring(7);
  }
  if (req.query && typeof req.query.token === 'string' && req.query.token.trim()) {
    return req.query.token.trim();
  }
  return null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerOrQueryToken(req);
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please login.' });
  }

  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Invalid or expired authentication token' });
  }

  req.user = payload;
  next();
}

export function optionalAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const token = extractBearerOrQueryToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      req.user = payload;
    }
  }
  next();
}

export async function getOrganizationRole(userId: string, organizationId: string): Promise<OrganizationRole | null> {
  try {
    const [rows] = await pool.query<any[]>(
      'SELECT om.role, o.created_by FROM organization_members om JOIN organizations o ON om.organization_id = o.id WHERE om.organization_id = ? AND om.user_id = ?',
      [organizationId, userId]
    );
    if (rows && rows.length > 0) {
      if (rows[0].created_by === userId) {
        return 'owner';
      }
      return rows[0].role as OrganizationRole;
    }
    // Check if user is the organization creator even if member row was missing
    const [orgRows] = await pool.query<any[]>('SELECT created_by FROM organizations WHERE id = ?', [organizationId]);
    if (orgRows && orgRows.length > 0 && orgRows[0].created_by === userId) {
      return 'owner';
    }
    return null;
  } catch (err) {
    return null;
  }
}

export async function isOrganizationCreator(userId: string, organizationId: string): Promise<boolean> {
  try {
    const [rows] = await pool.query<any[]>(
      'SELECT created_by FROM organizations WHERE id = ?',
      [organizationId]
    );
    if (rows && rows.length > 0) {
      return rows[0].created_by === userId;
    }
    return false;
  } catch (err) {
    return false;
  }
}

export async function isOrganizationOwner(userId: string, organizationId: string): Promise<boolean> {
  const role = await getOrganizationRole(userId, organizationId);
  return role === 'owner';
}

export async function isOrganizationManager(userId: string, organizationId: string): Promise<boolean> {
  const role = await getOrganizationRole(userId, organizationId);
  return role === 'owner' || role === 'manager';
}

export async function isOrganizationMember(userId: string, organizationId: string): Promise<boolean> {
  const role = await getOrganizationRole(userId, organizationId);
  return role !== null;
}

// Aliases for backwards compatibility
export const isTeamCreator = isOrganizationCreator;
export const getTeamRole = getOrganizationRole;
export const isTeamOwner = isOrganizationOwner;
export const isTeamManager = isOrganizationManager;
export const isTeamMember = isOrganizationMember;


export async function canViewDocument(
  user: AuthPayload | undefined,
  doc: any
): Promise<{ allowed: boolean; status?: number; error?: string }> {
  if (!user) {
    return { allowed: false, status: 401, error: 'Authentication required to access this document.' };
  }

  const docOrgId: string | null = doc.organization_id || doc.team_id || null;
  const isCreator = Boolean(doc.created_by && doc.created_by === user.id);

  // Standalone personal doc without org
  if (!docOrgId) {
    if (isCreator) return { allowed: true };
    return { allowed: false, status: 403, error: 'Personal documents are private to their creator.' };
  }

  // Must belong to the organization
  const isMember = await isOrganizationMember(user.id, docOrgId);
  if (!isMember) {
    return { allowed: false, status: 403, error: 'You are not a member of the workspace for this document.' };
  }

  // Check if personal copy or team copy isolation applies
  if (doc.copied_from_id) {
    if (doc.assigned_team_id) {
      const [teamRows] = await pool.query<any[]>(
        'SELECT 1 FROM organization_team_members WHERE team_id = ? AND user_id = ?',
        [doc.assigned_team_id, user.id]
      );
      const isMgr = await isOrganizationManager(user.id, docOrgId);
      if ((!teamRows || teamRows.length === 0) && !isCreator && !isMgr) {
        return { allowed: false, status: 403, error: 'You do not belong to the team assigned to this document copy.' };
      }
      return { allowed: true };
    } else {
      const isMgr = await isOrganizationManager(user.id, docOrgId);
      if (!isCreator && !isMgr) {
        return { allowed: false, status: 403, error: 'Personal document copies are private to their author.' };
      }
      return { allowed: true };
    }
  }

  // Master personal document (non-submittable): only creator (or org manager)
  if (doc.document_type === 'personal' && !doc.is_submittable) {
    const isMgr = await isOrganizationManager(user.id, docOrgId);
    if (!isCreator && !isMgr) {
      return { allowed: false, status: 403, error: 'Personal documents can only be accessed by their creator.' };
    }
  }

  return { allowed: true };
}

export async function canEditDocument(
  user: AuthPayload | undefined,
  doc: any
): Promise<{ allowed: boolean; status?: number; error?: string }> {
  const viewCheck = await canViewDocument(user, doc);
  if (!viewCheck.allowed) return viewCheck;
  const caller = user!;

  const docOrgId: string | null = doc.organization_id || doc.team_id || null;
  const isCreator = !doc.created_by || doc.created_by === caller.id;
  const isMgr = docOrgId ? await isOrganizationManager(caller.id, docOrgId) : false;

  // Submittable master specification protection
  if (doc.is_submittable && !doc.copied_from_id && !isCreator && !isMgr) {
    return {
      allowed: false,
      status: 403,
      error: 'Master deliverable specifications can only be edited by their creator.',
    };
  }

  // Personal document type protection
  if (doc.document_type === 'personal' && !isCreator && !isMgr) {
    return {
      allowed: false,
      status: 403,
      error: 'Personal documents can only be edited by their creator.',
    };
  }

  // Shared workspace / project_shared document:
  // If linked to a team-associated project that has explicit assigned teams, check if user is in one of the assigned teams (or creator/manager)
  if (doc.document_type === 'project_shared' && doc.project_id && !isCreator && !isMgr) {
    const [projRows] = await pool.query<any[]>('SELECT * FROM projects WHERE id = ?', [doc.project_id]);
    if (projRows && projRows.length > 0) {
      const proj = projRows[0];
      if (proj.created_by === caller.id) {
        return { allowed: true };
      }
      if (proj.association_type === 'team') {
        const [projTeams] = await pool.query<any[]>(
          'SELECT team_id FROM project_team_assignments WHERE project_id = ?',
          [doc.project_id]
        );
        if (projTeams && projTeams.length > 0) {
          const [memberInAssignedTeam] = await pool.query<any[]>(
            `SELECT 1 FROM project_team_assignments pta
             JOIN organization_team_members otm ON pta.team_id = otm.team_id
             WHERE pta.project_id = ? AND otm.user_id = ? LIMIT 1`,
            [doc.project_id, caller.id]
          );
          if (!memberInAssignedTeam || memberInAssignedTeam.length === 0) {
            return {
              allowed: false,
              status: 403,
              error: 'Only members assigned to this project can edit this shared document.',
            };
          }
        }
      }
    }
  }

  return { allowed: true };
}
