import { Hono } from 'hono';
import { createDb, projects, projectMembers, users } from '../db/schema';
import type { Env } from '../types/env';
import type { CreateProjectRequest, InviteMemberRequest, ApiResponse, Role } from '../types';
import { verifyProjectAccess } from './users';

export const projectRoutes = new Hono<{ Bindings: Env }>();

// Generate unique ID
function generateId(): string {
  return crypto.randomUUID();
}

// Generate invitation token
function generateInvitationToken(): string {
  return crypto.randomUUID().replace(/-/g, '');
}

// Create new project (user becomes gestor)
projectRoutes.post('/', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json<ApiResponse>({ success: false, error: 'Unauthorized' }, 401);
    }
    
    const token = authHeader.substring(7);
    const payload = JSON.parse(atob(token));
    
    if (payload.exp && payload.exp < Date.now()) {
      return c.json<ApiResponse>({ success: false, error: 'Token expired' }, 401);
    }
    
    const db = createDb(c.env.DB);
    const body: CreateProjectRequest = await c.req.json();
    
    const { name, description } = body;
    
    if (!name) {
      return c.json<ApiResponse>({ success: false, error: 'Project name is required' }, 400);
    }
    
    const now = new Date().toISOString();
    const projectId = generateId();
    
    // Create project
    await db.insert(projects).values({
      id: projectId,
      name,
      description: description || null,
      gestorId: payload.userId,
      createdAt: now,
      updatedAt: now,
    }).run();
    
    // Add creator as gestor member
    await db.insert(projectMembers).values({
      id: generateId(),
      projectId,
      userId: payload.userId,
      role: 'gestor',
      invitedEmail: null,
      invitationToken: null,
      invitationAccepted: true,
      createdAt: now,
      updatedAt: now,
    }).run();
    
    const project = await db.select().from(projects).where((p) => p.id === projectId).get();
    
    return c.json<ApiResponse<typeof project>>({ success: true, data: project }, 201);
  } catch (error) {
    console.error('Create project error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to create project' }, 500);
  }
});

// Get project by ID
projectRoutes.get('/:id', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json<ApiResponse>({ success: false, error: 'Unauthorized' }, 401);
    }
    
    const token = authHeader.substring(7);
    const payload = JSON.parse(atob(token));
    
    if (payload.exp && payload.exp < Date.now()) {
      return c.json<ApiResponse>({ success: false, error: 'Token expired' }, 401);
    }
    
    const db = createDb(c.env.DB);
    const projectId = c.req.param('id');
    
    const access = await verifyProjectAccess(db, payload.userId, projectId);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    const project = await db.select().from(projects).where((p) => p.id === projectId).get();
    
    if (!project) {
      return c.json<ApiResponse>({ success: false, error: 'Project not found' }, 404);
    }
    
    // Get members
    const members = await db.select({
      id: projectMembers.id,
      userId: projectMembers.userId,
      role: projectMembers.role,
      invitedEmail: projectMembers.invitedEmail,
      invitationAccepted: projectMembers.invitationAccepted,
      name: users.name,
      email: users.email,
    })
    .from(projectMembers)
    .leftJoin(users, (u) => u.id === projectMembers.userId)
    .where((pm) => pm.projectId === projectId)
    .all();
    
    return c.json<ApiResponse<{ project: typeof project; members: typeof members }>>({ 
      success: true, 
      data: { project, members } 
    });
  } catch (error) {
    console.error('Get project error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to get project' }, 500);
  }
});

// Update project (only gestor can update)
projectRoutes.put('/:id', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json<ApiResponse>({ success: false, error: 'Unauthorized' }, 401);
    }
    
    const token = authHeader.substring(7);
    const payload = JSON.parse(atob(token));
    
    if (payload.exp && payload.exp < Date.now()) {
      return c.json<ApiResponse>({ success: false, error: 'Token expired' }, 401);
    }
    
    const db = createDb(c.env.DB);
    const projectId = c.req.param('id');
    
    const access = await verifyProjectAccess(db, payload.userId, projectId, ['gestor']);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    const body: CreateProjectRequest = await c.req.json();
    const { name, description } = body;
    
    const updates: Record<string, string | null> = {};
    if (name !== undefined) updates.name = name;
    if (description !== undefined) updates.description = description;
    updates.updatedAt = new Date().toISOString();
    
    await db.update(projects).set(updates).where((p) => p.id === projectId).run();
    
    const project = await db.select().from(projects).where((p) => p.id === projectId).get();
    
    return c.json<ApiResponse<typeof project>>({ success: true, data: project });
  } catch (error) {
    console.error('Update project error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to update project' }, 500);
  }
});

// Delete project (only gestor can delete)
projectRoutes.delete('/:id', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json<ApiResponse>({ success: false, error: 'Unauthorized' }, 401);
    }
    
    const token = authHeader.substring(7);
    const payload = JSON.parse(atob(token));
    
    if (payload.exp && payload.exp < Date.now()) {
      return c.json<ApiResponse>({ success: false, error: 'Token expired' }, 401);
    }
    
    const db = createDb(c.env.DB);
    const projectId = c.req.param('id');
    
    const access = await verifyProjectAccess(db, payload.userId, projectId, ['gestor']);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    // Delete in order (foreign key constraints)
    await db.delete(projectMembers).where((pm) => pm.projectId === projectId).run();
    await db.delete(projects).where((p) => p.id === projectId).run();
    
    return c.json<ApiResponse>({ success: true, data: { message: 'Project deleted' } });
  } catch (error) {
    console.error('Delete project error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to delete project' }, 500);
  }
});

// Invite member to project (gestor only)
projectRoutes.post('/:id/invite', async (c) => {
  try {
    const authHeader = c.req.header('Authorization');
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return c.json<ApiResponse>({ success: false, error: 'Unauthorized' }, 401);
    }
    
    const token = authHeader.substring(7);
    const payload = JSON.parse(atob(token));
    
    if (payload.exp && payload.exp < Date.now()) {
      return c.json<ApiResponse>({ success: false, error: 'Token expired' }, 401);
    }
    
    const db = createDb(c.env.DB);
    const projectId = c.req.param('id');
    
    const access = await verifyProjectAccess(db, payload.userId, projectId, ['gestor']);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    const body: InviteMemberRequest = await c.req.json();
    const { email, role } = body;
    
    if (!email || !role) {
      return c.json<ApiResponse>({ success: false, error: 'Email and role are required' }, 400);
    }
    
    const validRoles: Role[] = ['tecnico', 'key_user', 'observador'];
    if (!validRoles.includes(role)) {
      return c.json<ApiResponse>({ success: false, error: 'Invalid role' }, 400);
    }
    
    // Check if user exists
    const existingUser = await db.select().from(users).where((u) => u.email === email).get();
    
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const invitationToken = generateInvitationToken();
    
    if (existingUser) {
      // Add as member directly
      await db.insert(projectMembers).values({
        id: generateId(),
        projectId,
        userId: existingUser.id,
        role,
        invitedEmail: email,
        invitationToken: null,
        invitationAccepted: true,
        createdAt: now,
        updatedAt: now,
      }).run();
      
      return c.json<ApiResponse>({ 
        success: true, 
        data: { message: 'User added to project', userId: existingUser.id } 
      });
    } else {
      // Create invitation for non-existent user
      await db.insert(projectMembers).values({
        id: generateId(),
        projectId,
        userId: '', // Will be updated when user accepts
        role,
        invitedEmail: email,
        invitationToken,
        invitationAccepted: false,
        createdAt: now,
        updatedAt: now,
      }).run();
      
      return c.json<ApiResponse<{ invitationToken: string }>>({ 
        success: true, 
        data: { 
          message: 'Invitation created',
          invitationToken 
        } 
      }, 201);
    }
  } catch (error) {
    console.error('Invite member error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to invite member' }, 500);
  }
});
