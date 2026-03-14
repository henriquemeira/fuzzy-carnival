import { Hono } from 'hono';
import { createDb, projectMembers, users, invitations } from '../db/schema';
import type { Env } from '../types/env';
import type { ApiResponse, Role } from '../types';

export const invitationRoutes = new Hono<{ Bindings: Env }>();

// Generate unique ID
function generateId(): string {
  return crypto.randomUUID();
}

// Accept invitation and register user
invitationRoutes.post('/accept', async (c) => {
  try {
    const body = await c.req.json();
    const { token, email, password, name } = body;
    
    if (!token || !email || !password || !name) {
      return c.json<ApiResponse>({ success: false, error: 'Missing required fields' }, 400);
    }
    
    const db = createDb(c.env.DB);
    
    // Find invitation
    const invitation = await db.select().from(invitations).where((i) => i.token === token).get();
    
    if (!invitation) {
      return c.json<ApiResponse>({ success: false, error: 'Invalid invitation token' }, 404);
    }
    
    if (invitation.accepted) {
      return c.json<ApiResponse>({ success: false, error: 'Invitation already used' }, 400);
    }
    
    if (new Date(invitation.expiresAt) < new Date()) {
      return c.json<ApiResponse>({ success: false, error: 'Invitation expired' }, 400);
    }
    
    if (invitation.email !== email) {
      return c.json<ApiResponse>({ success: false, error: 'Email does not match invitation' }, 400);
    }
    
    // Check if user already exists with this email
    const existingUser = await db.select().from(users).where((u) => u.email === email).get();
    
    if (existingUser) {
      return c.json<ApiResponse>({ success: false, error: 'User already exists. Please login.' }, 409);
    }
    
    // Create user
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    const passwordHash = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    
    const userId = generateId();
    const now = new Date().toISOString();
    
    await db.insert(users).values({
      id: userId,
      email,
      passwordHash,
      name,
      createdAt: now,
      updatedAt: now,
    }).run();
    
    // Update project member with user ID
    await db.update(projectMembers)
      .set({ 
        userId, 
        invitationAccepted: true,
        invitationToken: null,
        updatedAt: now 
      })
      .where((pm) => 
        pm.projectId === invitation.projectId && 
        pm.invitedEmail === email &&
        pm.invitationToken === token
      )
      .run();
    
    // Mark invitation as accepted
    await db.update(invitations)
      .set({ accepted: true })
      .where((i) => i.id === invitation.id)
      .run();
    
    // Create token for auto-login
    const authToken = btoa(JSON.stringify({ 
      userId, 
      email, 
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000 
    }));
    
    return c.json<ApiResponse<{ 
      message: string;
      token: string;
      user: { id: string; email: string; name: string }
    }>>({ 
      success: true, 
      data: { 
        message: 'Account created and invitation accepted',
        token: authToken,
        user: { id: userId, email, name }
      } 
    }, 201);
  } catch (error) {
    console.error('Accept invitation error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to accept invitation' }, 500);
  }
});

// Get invitation details (public endpoint)
invitationRoutes.get('/:token', async (c) => {
  try {
    const db = createDb(c.env.DB);
    const token = c.req.param('token');
    
    const invitation = await db.select({
      id: invitations.id,
      email: invitations.email,
      role: invitations.role,
      expiresAt: invitations.expiresAt,
      projectName: users.name,
    })
    .from(invitations)
    .leftJoin(users, (u) => u.id === invitations.projectId)
    .where((i) => i.token === token)
    .get();
    
    if (!invitation) {
      return c.json<ApiResponse>({ success: false, error: 'Invitation not found' }, 404);
    }
    
    if (invitation.accepted) {
      return c.json<ApiResponse>({ success: false, error: 'Invitation already used' }, 400);
    }
    
    if (new Date(invitation.expiresAt) < new Date()) {
      return c.json<ApiResponse>({ success: false, error: 'Invitation expired' }, 400);
    }
    
    return c.json<ApiResponse<typeof invitation>>({ success: true, data: invitation });
  } catch (error) {
    console.error('Get invitation error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to get invitation' }, 500);
  }
});
