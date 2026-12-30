"use server";

/**
 * Server Actions entry file — กระจาย logic ตามโดเมนไว้ใน `src/lib/actions/*`
 * โดยคงชื่อฟังก์ชันและชนิดข้อมูลเดิมทุกตัวที่ Client / Server Components เรียกใช้
 */

import {
  loginActionImpl,
  registerActionImpl,
  saveOnboardingActionImpl,
  forgotPasswordActionImpl,
  resetPasswordActionImpl,
  logoutActionImpl,
  type RegisterFormState,
} from "@/lib/actions/auth";
import {
  askAiActionImpl,
  clearAiActionImpl,
  submitGameResultActionImpl,
  type AiAnswer,
} from "@/lib/actions/games-ai";
import {
  adminSetModerationActionImpl,
  adminResolveUserReportActionImpl,
  adminResolveProjectReportActionImpl,
  adminSetFeedbackActionImpl,
} from "@/lib/actions/moderation";
import {
  createProjectActionImpl,
  updateProjectActionImpl,
  deleteProjectActionImpl,
  pingProjectViewActionImpl,
  pingProjectPlayActionImpl,
  type ProjectFormValues,
  type ProjectFormState,
} from "@/lib/actions/projects";
import {
  updateProfileSettingsActionImpl,
  updatePasswordActionImpl,
  updateSecurityActionImpl,
  updateNotificationsActionImpl,
  updateAppearanceActionImpl,
  updatePrivacyActionImpl,
  deleteAccountActionImpl,
  setLanguageActionImpl,
  setThemePreferenceActionImpl,
} from "@/lib/actions/settings";
import {
  toggleLikeActionImpl,
  toggleForkActionImpl,
  addCommentActionImpl,
  editCommentActionImpl,
  deleteCommentActionImpl,
  toggleCommentLikeActionImpl,
  toggleFollowActionImpl,
  updateProfileActionImpl,
  rateProfileActionImpl,
  sendMessageActionImpl,
  markNotificationsSeenActionImpl,
  createReportActionImpl,
  createFeedbackActionImpl,
  reportUserActionImpl,
  toggleBlockActionImpl,
  createProfilePostActionImpl,
  deleteProfilePostActionImpl,
} from "@/lib/actions/social";
import {
  createMediaUploadActionImpl,
  type MediaUploadTicket,
} from "@/lib/actions/uploads";

export type { RegisterFormState };
export type { AiAnswer };
export type { ProjectFormValues };
export type { ProjectFormState };
export type { MediaUploadTicket };

export async function loginAction(formData: FormData) {
  return loginActionImpl(formData);
}

export async function registerAction(
  _prevState: RegisterFormState,
  formData: FormData,
): Promise<RegisterFormState> {
  return registerActionImpl(_prevState, formData);
}

export async function saveOnboardingAction(formData: FormData) {
  return saveOnboardingActionImpl(formData);
}

export async function forgotPasswordAction(formData: FormData) {
  return forgotPasswordActionImpl(formData);
}

export async function resetPasswordAction(formData: FormData) {
  return resetPasswordActionImpl(formData);
}

export async function logoutAction() {
  return logoutActionImpl();
}

export async function askAiAction(question: string, context?: { topic?: string; seen?: string[] }): Promise<AiAnswer> {
  return askAiActionImpl(question, context);
}

export async function clearAiAction() {
  return clearAiActionImpl();
}

export async function submitGameResultAction(formData: FormData) {
  return submitGameResultActionImpl(formData);
}

export async function adminSetModerationAction(formData: FormData) {
  return adminSetModerationActionImpl(formData);
}

export async function adminResolveUserReportAction(formData: FormData) {
  return adminResolveUserReportActionImpl(formData);
}

export async function adminSetFeedbackAction(formData: FormData) {
  return adminSetFeedbackActionImpl(formData);
}

export async function adminResolveProjectReportAction(formData: FormData) {
  return adminResolveProjectReportActionImpl(formData);
}

export async function createProjectAction(
  _prevState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  return createProjectActionImpl(_prevState, formData);
}

export async function updateProjectAction(
  _prevState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  return updateProjectActionImpl(_prevState, formData);
}

export async function deleteProjectAction(formData: FormData) {
  return deleteProjectActionImpl(formData);
}

export async function pingProjectViewAction(slug: string) {
  return pingProjectViewActionImpl(slug);
}

export async function pingProjectPlayAction(slug: string) {
  return pingProjectPlayActionImpl(slug);
}

export async function updateProfileSettingsAction(formData: FormData) {
  return updateProfileSettingsActionImpl(formData);
}

export async function updatePasswordAction(formData: FormData) {
  return updatePasswordActionImpl(formData);
}

export async function updateSecurityAction(formData: FormData) {
  return updateSecurityActionImpl(formData);
}

export async function updateNotificationsAction(formData: FormData) {
  return updateNotificationsActionImpl(formData);
}

export async function updateAppearanceAction(formData: FormData) {
  return updateAppearanceActionImpl(formData);
}

export async function updatePrivacyAction(formData: FormData) {
  return updatePrivacyActionImpl(formData);
}

export async function deleteAccountAction(formData: FormData) {
  return deleteAccountActionImpl(formData);
}

export async function setLanguageAction(lang: string) {
  return setLanguageActionImpl(lang);
}

export async function setThemePreferenceAction(theme: string) {
  return setThemePreferenceActionImpl(theme);
}

export async function toggleLikeAction(projectId: string, slug: string) {
  return toggleLikeActionImpl(projectId, slug);
}

export async function toggleForkAction(projectId: string, slug: string) {
  return toggleForkActionImpl(projectId, slug);
}

export async function addCommentAction(formData: FormData): Promise<string | null> {
  return addCommentActionImpl(formData);
}

export async function editCommentAction(formData: FormData) {
  return editCommentActionImpl(formData);
}

export async function deleteCommentAction(formData: FormData) {
  return deleteCommentActionImpl(formData);
}

export async function toggleCommentLikeAction(commentId: string, slug: string) {
  return toggleCommentLikeActionImpl(commentId, slug);
}

export async function toggleFollowAction(username: string) {
  return toggleFollowActionImpl(username);
}

export async function updateProfileAction(formData: FormData) {
  return updateProfileActionImpl(formData);
}

export async function rateProfileAction(targetUsername: string, stars: number) {
  return rateProfileActionImpl(targetUsername, stars);
}

export async function sendMessageAction(formData: FormData): Promise<{ ok: boolean; slow?: boolean }> {
  return sendMessageActionImpl(formData);
}

export async function markNotificationsSeenAction() {
  return markNotificationsSeenActionImpl();
}

export async function createReportAction(formData: FormData) {
  return createReportActionImpl(formData);
}

export async function createFeedbackAction(formData: FormData) {
  return createFeedbackActionImpl(formData);
}

export async function reportUserAction(formData: FormData) {
  return reportUserActionImpl(formData);
}

export async function toggleBlockAction(formData: FormData) {
  return toggleBlockActionImpl(formData);
}

export async function createProfilePostAction(formData: FormData) {
  return createProfilePostActionImpl(formData);
}

export async function deleteProfilePostAction(formData: FormData) {
  return deleteProfilePostActionImpl(formData);
}

export async function createMediaUploadAction(
  kind: "image" | "video",
  contentType: string,
  size: number,
): Promise<MediaUploadTicket> {
  return createMediaUploadActionImpl(kind, contentType, size);
}

