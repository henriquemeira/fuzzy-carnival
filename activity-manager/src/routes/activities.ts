import { Hono } from 'hono';
import { createDb, activities, activityHistory, activityNotes, projects, projectMembers, users } from '../db/schema';
import type { Env } from '../types/env';
import type { 
  CreateActivityRequest, 
  UpdateActivityRequest,
  CreateHistoryRequest,
  CreateNoteRequest,
  ApiResponse,
  Priority,
  Status,
  Role 
} from '../types';
import { verifyProjectAccess } from './users';

export const activityRoutes = new Hono<{ Bindings: Env }>();

// Generate unique ID
function generateId(): string {
  return crypto.randomUUID();
}

// Get all activities for a project
activityRoutes.get('/project/:projectId', async (c) => {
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
    const projectId = c.req.param('projectId');
    
    const access = await verifyProjectAccess(db, payload.userId, projectId);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    const allActivities = await db.select().from(activities).where((a) => a.projectId === projectId).all();
    
    // Enrich with user names
    const enrichedActivities = await Promise.all(allActivities.map(async (activity) => {
      let responsibleTechnicalName = null;
      let responsibleFunctionalName = null;
      
      if (activity.responsibleTechnicalId) {
        const techUser = await db.select().from(users).where((u) => u.id === activity.responsibleTechnicalId).get();
        responsibleTechnicalName = techUser?.name || null;
      }
      
      if (activity.responsibleFunctionalId) {
        const funcUser = await db.select().from(users).where((u) => u.id === activity.responsibleFunctionalId).get();
        responsibleFunctionalName = funcUser?.name || null;
      }
      
      return {
        ...activity,
        responsibleTechnicalName,
        responsibleFunctionalName,
      };
    }));
    
    return c.json<ApiResponse<typeof enrichedActivities>>({ success: true, data: enrichedActivities });
  } catch (error) {
    console.error('Get activities error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to get activities' }, 500);
  }
});

// Get single activity
activityRoutes.get('/:id', async (c) => {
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
    const activityId = c.req.param('id');
    
    const activity = await db.select().from(activities).where((a) => a.id === activityId).get();
    
    if (!activity) {
      return c.json<ApiResponse>({ success: false, error: 'Activity not found' }, 404);
    }
    
    const access = await verifyProjectAccess(db, payload.userId, activity.projectId);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    // Get history and notes based on permissions
    let history = [];
    let notes = [];
    
    const canViewAllHistory = ['gestor', 'tecnico', 'key_user'].includes(access.role!);
    const canViewNotes = ['gestor', 'key_user'].includes(access.role!);
    
    if (canViewAllHistory) {
      history = await db.select({
        id: activityHistory.id,
        activityId: activityHistory.activityId,
        userId: activityHistory.userId,
        description: activityHistory.description,
        request: activityHistory.request,
        response: activityHistory.response,
        isPublic: activityHistory.isPublic,
        attachments: activityHistory.attachments,
        createdAt: activityHistory.createdAt,
        userName: users.name,
      })
      .from(activityHistory)
      .leftJoin(users, (u) => u.id === activityHistory.userId)
      .where((ah) => ah.activityId === activityId)
      .orderBy((ah) => ah.createdAt)
      .all();
    } else {
      // Only public history for observers/agregados
      history = await db.select({
        id: activityHistory.id,
        activityId: activityHistory.activityId,
        userId: activityHistory.userId,
        description: activityHistory.description,
        request: activityHistory.request,
        response: activityHistory.response,
        isPublic: activityHistory.isPublic,
        attachments: activityHistory.attachments,
        createdAt: activityHistory.createdAt,
        userName: users.name,
      })
      .from(activityHistory)
      .leftJoin(users, (u) => u.id === activityHistory.userId)
      .where((ah) => ah.activityId === activityId && ah.isPublic === 1)
      .orderBy((ah) => ah.createdAt)
      .all();
    }
    
    if (canViewNotes) {
      notes = await db.select({
        id: activityNotes.id,
        activityId: activityNotes.activityId,
        userId: activityNotes.userId,
        text: activityNotes.text,
        createdAt: activityNotes.createdAt,
        userName: users.name,
      })
      .from(activityNotes)
      .leftJoin(users, (u) => u.id === activityNotes.userId)
      .where((an) => an.activityId === activityId)
      .orderBy((an) => an.createdAt)
      .all();
    }
    
    return c.json<ApiResponse<{ 
      activity: typeof activity; 
      history: typeof history;
      notes: typeof notes;
    }>>({ 
      success: true, 
      data: { activity, history, notes } 
    });
  } catch (error) {
    console.error('Get activity error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to get activity' }, 500);
  }
});

// Create new activity
activityRoutes.post('/project/:projectId', async (c) => {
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
    const projectId = c.req.param('projectId');
    
    const access = await verifyProjectAccess(db, payload.userId, projectId, ['gestor']);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    const body: CreateActivityRequest = await c.req.json();
    const { 
      subject, 
      description, 
      responsible_technical_id, 
      responsible_functional_id,
      activation_date,
      due_date,
      priority,
      status = 'aberto',
      aggregated_members 
    } = body;
    
    if (!subject || !description || !activation_date || !priority) {
      return c.json<ApiResponse>({ success: false, error: 'Missing required fields' }, 400);
    }
    
    // Calculate schedule indicator
    const now = new Date();
    const dueDate = due_date ? new Date(due_date) : null;
    const scheduleIndicator: 'no_prazo' | 'atrasado' = dueDate && dueDate < now ? 'atrasado' : 'no_prazo';
    
    const activityId = generateId();
    const activityData = {
      id: activityId,
      projectId,
      subject,
      description,
      responsibleTechnicalId: responsible_technical_id || null,
      responsibleFunctionalId: responsible_functional_id || null,
      activationDate: activation_date,
      dueDate: due_date || null,
      completionDate: null,
      priority,
      status,
      scheduleIndicator,
      aggregatedMembers: aggregated_members ? JSON.stringify(aggregated_members) : null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    
    await db.insert(activities).values(activityData).run();
    
    const activity = await db.select().from(activities).where((a) => a.id === activityId).get();
    
    return c.json<ApiResponse<typeof activity>>({ success: true, data: activity }, 201);
  } catch (error) {
    console.error('Create activity error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to create activity' }, 500);
  }
});

// Update activity
activityRoutes.put('/:id', async (c) => {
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
    const activityId = c.req.param('id');
    
    const activity = await db.select().from(activities).where((a) => a.id === activityId).get();
    
    if (!activity) {
      return c.json<ApiResponse>({ success: false, error: 'Activity not found' }, 404);
    }
    
    const access = await verifyProjectAccess(db, payload.userId, activity.projectId);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    // Only gestor can update activity header
    if (access.role !== 'gestor') {
      return c.json<ApiResponse>({ success: false, error: 'Only gestor can update activity' }, 403);
    }
    
    const body: UpdateActivityRequest = await c.req.json();
    
    const updates: Record<string, string | null> = {};
    if (body.subject !== undefined) updates.subject = body.subject;
    if (body.description !== undefined) updates.description = body.description;
    if (body.responsible_technical_id !== undefined) updates.responsibleTechnicalId = body.responsible_technical_id;
    if (body.responsible_functional_id !== undefined) updates.responsibleFunctionalId = body.responsible_functional_id;
    if (body.due_date !== undefined) updates.dueDate = body.due_date;
    if (body.priority !== undefined) updates.priority = body.priority;
    if (body.status !== undefined) {
      updates.status = body.status;
      if (body.status === 'finalizado') {
        updates.completionDate = new Date().toISOString();
      }
    }
    if (body.aggregated_members !== undefined) {
      updates.aggregatedMembers = body.aggregated_members ? JSON.stringify(body.aggregated_members) : null;
    }
    updates.updatedAt = new Date().toISOString();
    
    // Recalculate schedule indicator if due date changed
    if (updates.dueDate !== undefined || updates.status === 'finalizado') {
      const dueDate = updates.dueDate ? new Date(updates.dueDate) : (activity.dueDate ? new Date(activity.dueDate) : null);
      const now = new Date();
      updates.scheduleIndicator = dueDate && dueDate < now ? 'atrasado' : 'no_prazo';
    }
    
    await db.update(activities).set(updates).where((a) => a.id === activityId).run();
    
    const updatedActivity = await db.select().from(activities).where((a) => a.id === activityId).get();
    
    return c.json<ApiResponse<typeof updatedActivity>>({ success: true, data: updatedActivity });
  } catch (error) {
    console.error('Update activity error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to update activity' }, 500);
  }
});

// Add history entry to activity
activityRoutes.post('/:id/history', async (c) => {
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
    const activityId = c.req.param('id');
    
    const activity = await db.select().from(activities).where((a) => a.id === activityId).get();
    
    if (!activity) {
      return c.json<ApiResponse>({ success: false, error: 'Activity not found' }, 404);
    }
    
    const access = await verifyProjectAccess(db, payload.userId, activity.projectId);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    // Only gestor and tecnico can add history
    if (!['gestor', 'tecnico'].includes(access.role!)) {
      return c.json<ApiResponse>({ success: false, error: 'Insufficient permissions' }, 403);
    }
    
    const body: CreateHistoryRequest = await c.req.json();
    const { description, request, response, is_public = false, attachments } = body;
    
    if (!description) {
      return c.json<ApiResponse>({ success: false, error: 'Description is required' }, 400);
    }
    
    const historyId = generateId();
    
    await db.insert(activityHistory).values({
      id: historyId,
      activityId,
      userId: payload.userId,
      description,
      request: request || null,
      response: response || null,
      isPublic: is_public,
      attachments: attachments ? JSON.stringify(attachments) : null,
      createdAt: new Date().toISOString(),
    }).run();
    
    const history = await db.select({
      id: activityHistory.id,
      activityId: activityHistory.activityId,
      userId: activityHistory.userId,
      description: activityHistory.description,
      request: activityHistory.request,
      response: activityHistory.response,
      isPublic: activityHistory.isPublic,
      attachments: activityHistory.attachments,
      createdAt: activityHistory.createdAt,
      userName: users.name,
    })
    .from(activityHistory)
    .leftJoin(users, (u) => u.id === activityHistory.userId)
    .where((ah) => ah.id === historyId)
    .get();
    
    return c.json<ApiResponse<typeof history>>({ success: true, data: history }, 201);
  } catch (error) {
    console.error('Add history error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to add history' }, 500);
  }
});

// Add note to activity
activityRoutes.post('/:id/notes', async (c) => {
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
    const activityId = c.req.param('id');
    
    const activity = await db.select().from(activities).where((a) => a.id === activityId).get();
    
    if (!activity) {
      return c.json<ApiResponse>({ success: false, error: 'Activity not found' }, 404);
    }
    
    const access = await verifyProjectAccess(db, payload.userId, activity.projectId);
    
    if (!access.allowed) {
      return c.json<ApiResponse>({ success: false, error: access.error }, 403);
    }
    
    // Only gestor and key_user can add notes
    if (!['gestor', 'key_user'].includes(access.role!)) {
      return c.json<ApiResponse>({ success: false, error: 'Insufficient permissions' }, 403);
    }
    
    const body: CreateNoteRequest = await c.req.json();
    const { text } = body;
    
    if (!text) {
      return c.json<ApiResponse>({ success: false, error: 'Text is required' }, 400);
    }
    
    const noteId = generateId();
    
    await db.insert(activityNotes).values({
      id: noteId,
      activityId,
      userId: payload.userId,
      text,
      createdAt: new Date().toISOString(),
    }).run();
    
    const note = await db.select({
      id: activityNotes.id,
      activityId: activityNotes.activityId,
      userId: activityNotes.userId,
      text: activityNotes.text,
      createdAt: activityNotes.createdAt,
      userName: users.name,
    })
    .from(activityNotes)
    .leftJoin(users, (u) => u.id === activityNotes.userId)
    .where((an) => an.id === noteId)
    .get();
    
    return c.json<ApiResponse<typeof note>>({ success: true, data: note }, 201);
  } catch (error) {
    console.error('Add note error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to add note' }, 500);
  }
});
