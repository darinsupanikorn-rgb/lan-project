"use server";

/**
 * Server Actions entry file — กระจาย logic ตามโดเมนไว้ใน `src/lib/actions/*`
 * โดยคงชื่อฟังก์ชันและชนิดข้อมูลเดิมทุกตัวที่ Client / Server Components เรียกใช้
 */

import {
  forgotPasswordImpl,
  loginImpl,
  logoutImpl,
  registerImpl,
  resetPasswordImpl,
  saveOnboardingImpl,
  type RegisterFormState,
} from "@/lib/actions/auth";
import {
  askAiImpl,
  askAiPreviewImpl,
  clearAiImpl,
  submitGameResultImpl,
} from "@/lib/actions/games-ai";
import {
  adminResolveUserReportImpl,
  adminSetModerationImpl,
  createFeedbackImpl,
  createReportImpl,
  reportUserImpl,
  toggleBlockImpl,
} from "@/lib/actions/moderation";
import {
  createProjectImpl,
  deleteProjectImpl,
  pingProjectPlayImpl,
  pingProjectViewImpl,
  updateProjectImpl,
  type ProjectFormState,
  type ProjectFormValues,
} from "@/lib/actions/projects";
import {
  deleteAccountImpl,
  setThemePreferenceImpl,
  updateAppearanceImpl,
  updateNotificationsImpl,
  updatePasswordImpl,
  updatePrivacyImpl,
  updateProfileImpl,
  updateProfileSettingsImpl,
  updateSecurityImpl,
} from "@/lib/actions/settings";
import {
  addCommentImpl,
  createProfilePostImpl,
  deleteCommentImpl,
  deleteProfilePostImpl,
  editCommentImpl,
  markNotificationsSeenImpl,
  rateProfileImpl,
  sendMessageImpl,
  toggleCommentLikeImpl,
  toggleFollowImpl,
  toggleForkImpl,
  toggleLikeImpl,
} from "@/lib/actions/social";
import { createMediaUploadImpl, type MediaUploadTicket } from "@/lib/actions/uploads";

export type { MediaUploadTicket, ProjectFormState, ProjectFormValues, RegisterFormState };

/* ---------------- auth ---------------- */

export async function loginAction(formData: FormData) {
  return loginImpl(formData);
}

export async function registerAction(
  prevState: RegisterFormState,
  formData: FormData,
): Promise<RegisterFormState> {
  return registerImpl(prevState, formData);
}

export async function saveOnboardingAction(formData: FormData) {
  return saveOnboardingImpl(formData);
}

export async function forgotPasswordAction(formData: FormData) {
  return forgotPasswordImpl(formData);
}

export async function resetPasswordAction(formData: FormData) {
  return resetPasswordImpl(formData);
}

export async function logoutAction() {
  return logoutImpl();
}

/* ---------------- social & comments ---------------- */

export async function toggleLikeAction(projectId: string, slug: string) {
  return toggleLikeImpl(projectId, slug);
}

export async function toggleForkAction(projectId: string, slug: string) {
  return toggleForkImpl(projectId, slug);
}

export async function addCommentAction(formData: FormData) {
  return addCommentImpl(formData);
}

export async function editCommentAction(formData: FormData) {
  return editCommentImpl(formData);
}

export async function deleteCommentAction(formData: FormData) {
  return deleteCommentImpl(formData);
}

export async function toggleCommentLikeAction(commentId: string, slug: string) {
  return toggleCommentLikeImpl(commentId, slug);
}

export async function toggleFollowAction(username: string) {
  return toggleFollowImpl(username);
}

export async function rateProfileAction(targetUsername: string, stars: number) {
  return rateProfileImpl(targetUsername, stars);
}

export async function sendMessageAction(formData: FormData) {
  return sendMessageImpl(formData);
}

export async function markNotificationsSeenAction() {
  return markNotificationsSeenImpl();
}

export async function createProfilePostAction(formData: FormData) {
  return createProfilePostImpl(formData);
}

export async function deleteProfilePostAction(formData: FormData) {
  return deleteProfilePostImpl(formData);
}

/* ---------------- AI & weekly mini-game ---------------- */

export async function askAiAction(formData: FormData) {
  return askAiImpl(formData);
}

export async function askAiPreviewAction(question: string) {
  return askAiPreviewImpl(question);
}

export async function clearAiAction() {
  return clearAiImpl();
}

export async function submitGameResultAction(formData: FormData) {
  return submitGameResultImpl(formData);
}

/* ---------------- uploads & projects ---------------- */

export async function createMediaUploadAction(
  kind: "image" | "video",
  contentType: string,
  size: number,
): Promise<MediaUploadTicket> {
  return createMediaUploadImpl(kind, contentType, size);
}

export async function createProjectAction(
  prevState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  return createProjectImpl(prevState, formData);
}

export async function updateProjectAction(
  prevState: ProjectFormState,
  formData: FormData,
): Promise<ProjectFormState> {
  return updateProjectImpl(prevState, formData);
}

export async function deleteProjectAction(formData: FormData) {
  return deleteProjectImpl(formData);
}

export async function pingProjectViewAction(slug: string) {
  return pingProjectViewImpl(slug);
}

export async function pingProjectPlayAction(slug: string) {
  return pingProjectPlayImpl(slug);
}

/* ---------------- moderation & reports ---------------- */

export async function adminSetModerationAction(formData: FormData) {
  return adminSetModerationImpl(formData);
}

export async function adminResolveUserReportAction(formData: FormData) {
  return adminResolveUserReportImpl(formData);
}

export async function createReportAction(formData: FormData) {
  return createReportImpl(formData);
}

export async function createFeedbackAction(formData: FormData) {
  return createFeedbackImpl(formData);
}

export async function reportUserAction(formData: FormData) {
  return reportUserImpl(formData);
}

export async function toggleBlockAction(formData: FormData) {
  return toggleBlockImpl(formData);
}

/* ---------------- profile & settings ---------------- */

export async function updateProfileAction(formData: FormData) {
  return updateProfileImpl(formData);
}

export async function updateProfileSettingsAction(formData: FormData) {
  return updateProfileSettingsImpl(formData);
}

export async function updatePasswordAction(formData: FormData) {
  return updatePasswordImpl(formData);
}

export async function updateSecurityAction(formData: FormData) {
  return updateSecurityImpl(formData);
}

export async function updateNotificationsAction(formData: FormData) {
  return updateNotificationsImpl(formData);
}

export async function updateAppearanceAction(formData: FormData) {
  return updateAppearanceImpl(formData);
}

export async function updatePrivacyAction(formData: FormData) {
  return updatePrivacyImpl(formData);
}

export async function deleteAccountAction(formData: FormData) {
  return deleteAccountImpl(formData);
}

export async function setThemePreferenceAction(theme: string) {
  return setThemePreferenceImpl(theme);
}
