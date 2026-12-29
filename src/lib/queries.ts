/**
 * Public query barrel — แยกโค้ดตามโดเมนภายใต้ `src/lib/queries/*`
 * โดยคงทุกชนิดข้อมูลและฟังก์ชันเดิมที่หน้าเว็บและ Server Actions เรียกใช้
 */

export {
  isFollowing,
  visibleOwner,
  type CommentView,
  type ProjectView,
  type UserRole,
  type UserView,
} from "./queries/shared";

export {
  getOnboarding,
  getUserById,
  getUserByUsername,
  getUsersByIds,
  listUsers,
  searchUsers,
  type OnboardingView,
} from "./queries/users";

export {
  categoryCounts,
  getProject,
  getProjectById,
  getProjectsBySlugs,
  isHeroQualityProject,
  isShelfQualityProject,
  isTestSpamProject,
  listAllProjectsForApps,
  listForkedProjects,
  listProjects,
  listProjectsByAuthor,
  listProjectsByCategory,
  popularSearchChips,
  recommendedProjects,
  savedProjects,
  searchProjects,
  selectWithTieredAuthorCap,
} from "./queries/projects-core";

export { getHomeFeed, type PublicHomeSnapshot } from "./queries/home-feed";

export {
  currentGame,
  ensureCurrentGame,
  issueGameSession,
  weeklyNews,
  type GamePlayer,
  type GameView,
  type NewsItem,
} from "./queries/games-news";

export {
  didIBlock,
  isBlocked,
  isMutualFollow,
  listComments,
  listProfilePosts,
  mutualFollowIds,
  myRatingFor,
  notificationsFor,
  profilePostCount,
  unreadNotifications,
  type CommentRow,
  type Notif,
  type ProfilePost,
} from "./queries/social";

export {
  aiHistory,
  conversationsFor,
  messagesWith,
  unreadMessages,
  type AiMessage,
  type AiMeta,
  type Conversation,
  type MessageView,
} from "./queries/chat-ai";
