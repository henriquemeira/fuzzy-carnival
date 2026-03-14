import { Hono } from 'hono';
import { createDb, users, projects, projectMembers, activities, activityHistory, activityNotes } from '../db/schema';
import type { Env } from '../types/env';
import type { 
  CreateProjectRequest, 
  InviteMemberRequest, 
  CreateActivityRequest, 
  UpdateActivityRequest,
  CreateHistoryRequest,
  CreateNoteRequest,
  ApiResponse,
  Role 
} from '../types';

export const userRoutes = new Hono<{ Bindings: Env }>();

// Get current user's projects
userRoutes.get('/projects', async (c) => {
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
    
    // Get projects where user is gestor or member
    const gestorProjects = await db.select().from(projects).where((p) => p.gestorId === payload.userId).all();
    
    const memberRecords = await db.select().from(projectMembers).where((pm) => pm.userId === payload.userId).all();
    const memberProjectIds = memberRecords.map(m => m.projectId);
    
    let memberProjects = [];
    if (memberProjectIds.length > 0) {
      memberProjects = await db.select().from(projects).where((p) => 
        memberProjectIds.includes(p.id)
      ).all();
    }
    
    const allProjects = [...gestorProjects, ...memberProjects];
    
    // Enrich with role information
    const projectsWithRole = await Promise.all(allProjects.map(async (project) => {
      let role: Role = 'observador';
      
      if (project.gestorId === payload.userId) {
        role = 'gestor';
      } else {
        const memberRecord = memberRecords.find(m => m.projectId === project.id);
        if (memberRecord) {
          role = memberRecord.role as Role;
        }
      }
      
      return {
        ...project,
        userRole: role,
      };
    }));
    
    return c.json<ApiResponse<typeof projectsWithRole>>({ success: true, data: projectsWithRole });
  } catch (error) {
    console.error('Get projects error:', error);
    return c.json<ApiResponse>({ success: false, error: 'Failed to get projects' }, 500);
  }
});

// Helper to verify user has access to project
async function verifyProjectAccess(
  db: any, 
  userId: string, 
  projectId: string, 
  requiredRoles?: Role[]
): Promise<{ allowed: boolean; role?: Role; error?: string }> {
  const project = await db.select().from(projects).where((p) => p.id === projectId).get();
  
  if (!project) {
    return { allowed: false, error: 'Project not found' };
  }
  
  let role: Role | undefined;
  
  if (project.gestorId === userId) {
    role = 'gestor';
  } else {
    const memberRecord = await db.select().from(projectMembers).where((pm) => 
      pm.projectId === projectId && pm.userId === userId
    ).get();
    
    if (memberRecord) {
      role = memberRecord.role as Role;
    }
  }
  
  if (!role) {
    return { allowed: false, error: 'Access denied' };
  }
  
  if (requiredRoles && !requiredRoles.includes(role)) {
    return { allowed: false, error: 'Insufficient permissions' };
  }
  
  return { allowed: true, role };
}

export { verifyProjectAccess };
