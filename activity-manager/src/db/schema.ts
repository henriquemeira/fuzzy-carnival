import { drizzle } from 'drizzle-orm/d1';
import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import { relations } from 'drizzle-orm';

// Users table
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// Projects table
export const projects = sqliteTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  gestorId: text('gestor_id').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// Project members table (links users to projects with roles)
export const projectMembers = sqliteTable('project_members', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull(),
  userId: text('user_id').notNull(),
  role: text('role').notNull(), // 'gestor', 'tecnico', 'key_user', 'observador'
  invitedEmail: text('invited_email'),
  invitationToken: text('invitation_token'),
  invitationAccepted: integer('invitation_accepted', { mode: 'boolean' }).default(false),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// Activities table
export const activities = sqliteTable('activities', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull(),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  responsibleTechnicalId: text('responsible_technical_id'),
  responsibleFunctionalId: text('responsible_functional_id'),
  activationDate: text('activation_date').notNull(),
  dueDate: text('due_date'),
  completionDate: text('completion_date'),
  priority: text('priority').notNull(), // 'baixo', 'medio', 'alto', 'critico'
  status: text('status').notNull(), // 'aberto', 'em_andamento', etc.
  scheduleIndicator: text('schedule_indicator').notNull(), // 'no_prazo', 'atrasado'
  aggregatedMembers: text('aggregated_members'), // JSON array of user IDs
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

// Activity history table
export const activityHistory = sqliteTable('activity_history', {
  id: text('id').primaryKey(),
  activityId: text('activity_id').notNull(),
  userId: text('user_id').notNull(),
  description: text('description').notNull(),
  request: text('request'),
  response: text('response'),
  isPublic: integer('is_public', { mode: 'boolean' }).default(false),
  attachments: text('attachments'), // JSON array of attachment URLs
  createdAt: text('created_at').notNull(),
});

// Activity notes table
export const activityNotes = sqliteTable('activity_notes', {
  id: text('id').primaryKey(),
  activityId: text('activity_id').notNull(),
  userId: text('user_id').notNull(),
  text: text('text').notNull(),
  createdAt: text('created_at').notNull(),
});

// Invitations table (for inviting users who don't have accounts yet)
export const invitations = sqliteTable('invitations', {
  id: text('id').primaryKey(),
  projectId: text('project_id').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull(),
  token: text('token').notNull().unique(),
  accepted: integer('accepted', { mode: 'boolean' }).default(false),
  expiresAt: text('expires_at').notNull(),
  createdAt: text('created_at').notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  projectMembers: many(projectMembers),
  managedProjects: many(projects, { relationName: 'gestor' }),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  gestor: one(users, {
    fields: [projects.gestorId],
    references: [users.id],
    relationName: 'gestor',
  }),
  members: many(projectMembers),
  activities: many(activities),
}));

export const projectMembersRelations = relations(projectMembers, ({ one }) => ({
  project: one(projects, {
    fields: [projectMembers.projectId],
    references: [projects.id],
  }),
  user: one(users, {
    fields: [projectMembers.userId],
    references: [users.id],
  }),
}));

export const activitiesRelations = relations(activities, ({ one, many }) => ({
  project: one(projects, {
    fields: [activities.projectId],
    references: [projects.id],
  }),
  responsibleTechnical: one(users, {
    fields: [activities.responsibleTechnicalId],
    references: [users.id],
    relationName: 'technical',
  }),
  responsibleFunctional: one(users, {
    fields: [activities.responsibleFunctionalId],
    references: [users.id],
    relationName: 'functional',
  }),
  history: many(activityHistory),
  notes: many(activityNotes),
}));

export const activityHistoryRelations = relations(activityHistory, ({ one }) => ({
  activity: one(activities, {
    fields: [activityHistory.activityId],
    references: [activities.id],
  }),
  user: one(users, {
    fields: [activityHistory.userId],
    references: [users.id],
  }),
}));

export const activityNotesRelations = relations(activityNotes, ({ one }) => ({
  activity: one(activities, {
    fields: [activityNotes.activityId],
    references: [activities.id],
  }),
  user: one(users, {
    fields: [activityNotes.userId],
    references: [users.id],
  }),
}));

// Type exports
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Project = typeof projects.$inferSelect;
export type NewProject = typeof projects.$inferInsert;
export type ProjectMember = typeof projectMembers.$inferSelect;
export type NewProjectMember = typeof projectMembers.$inferInsert;
export type Activity = typeof activities.$inferSelect;
export type NewActivity = typeof activities.$inferInsert;
export type ActivityHistoryEntry = typeof activityHistory.$inferSelect;
export type NewActivityHistory = typeof activityHistory.$inferInsert;
export type ActivityNote = typeof activityNotes.$inferSelect;
export type NewActivityNote = typeof activityNotes.$inferInsert;
export type Invitation = typeof invitations.$inferSelect;
export type NewInvitation = typeof invitations.$inferInsert;

// Helper function to create database instance
export function createDb(d1Database: D1Database) {
  return drizzle(d1Database);
}
