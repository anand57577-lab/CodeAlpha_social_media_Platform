"use strict";

import {
  apiFetch,
  escapeHTML,
  avatarFallbackUrl,
  optimizeMediaUrl,
  formatTimeAgo,
  notify,
  getInstantUserOrRedirect,
  requireAuthenticatedUser,
} from "./api.js";
import {
  initAppShell,
  renderPostCard,
  bindPostInteractions,
  openStoryViewerModal,
  openModal,
  closeModal,
  updateUnreadNotificationBadge,
  renderCommentItem,
  renderPostMedia,
} from "./ui-components.js";

document.addEventListener("DOMContentLoaded", async () => {
  const cachedUser = getInstantUserOrRedirect("login.html");
  if (cachedUser === null && !localStorage.getItem("aura_token") && !sessionStorage.getItem("aura_token")) {
    return;
  }

  const userPromise = requireAuthenticatedUser("login.html");
  const currentUser = cachedUser || (await userPromise);
  if (!currentUser) return;

  const pageHandlers = {
    onPostCreated: null,
    onStoryCreated: null,
  };

  initAppShell(currentUser, {
    onPostCreated: (post) => pageHandlers.onPostCreated?.(post),
    onStoryCreated: (story) => pageHandlers.onStoryCreated?.(story),
  });

  // Sync fresh user profile & unread notification badge in background
  userPromise.then((freshUser) => {
    if (!freshUser) return;
    document.querySelectorAll(".profile-mini").forEach((box) => {
      const img = box.querySelector("img");
      const nameEl = box.querySelector(".user-meta strong");
      const handleEl = box.querySelector(".user-meta small");
      if (img) img.src = avatarFallbackUrl(freshUser);
      if (nameEl) nameEl.textContent = freshUser.fullName;
      if (handleEl) handleEl.textContent = `@${freshUser.username}`;
    });
    updateUnreadNotificationBadge(freshUser.stats?.unreadNotifications);
  });

  // ===================================================
  // 1. HOME FEED PAGE
  // ===================================================
  const feedPostsEl = document.getElementById("feedPosts");
  if (feedPostsEl) {
    bindPostInteractions();
    populateRightRail(currentUser);
    loadHomeStories(currentUser);
    loadHomeFeed();

    pageHandlers.onPostCreated = (post) => {
      const empty = feedPostsEl.querySelector(".empty-state");
      if (empty) empty.remove();
      feedPostsEl.insertAdjacentHTML("afterbegin", renderPostCard(post));
    };

    pageHandlers.onStoryCreated = () => {
      loadHomeStories(currentUser);
    };
  }

  // ===================================================
  // 2. EXPLORE PAGE
  // ===================================================
  const exploreGridEl = document.getElementById("exploreGrid");
  if (exploreGridEl) {
    initExplorePage();
  }

  // ===================================================
  // 3. PROFILE PAGE
  // ===================================================
  const profileGridEl = document.getElementById("profileGrid");
  if (profileGridEl) {
    initProfilePage(currentUser, pageHandlers);
  }

  // ===================================================
  // 4. NOTIFICATIONS PAGE
  // ===================================================
  const notificationListEl = document.getElementById("notificationList");
  if (notificationListEl) {
    initNotificationsPage();
  }

  // ===================================================
  // 5. MESSAGES PAGE
  // ===================================================
  const chatMessagesEl = document.getElementById("chatMessages");
  if (chatMessagesEl) {
    initMessagesPage(currentUser);
  }

  // ===================================================
  // 6. SINGLE POST DETAIL PAGE
  // ===================================================
  const postDetailEl = document.getElementById("postDetailContainer");
  if (postDetailEl) {
    initPostDetailPage(postDetailEl);
  }
});

async function populateRightRail(currentUser) {
  const railProfile = document.querySelector(".rail-profile");
  if (railProfile) {
    const img = railProfile.querySelector("img");
    const nameEl = railProfile.querySelector(".user-meta strong");
    const subEl = railProfile.querySelector(".user-meta small");
    if (img) img.src = avatarFallbackUrl(currentUser);
    if (nameEl) nameEl.textContent = currentUser.fullName;
    if (subEl) subEl.textContent = `@${currentUser.username}`;
  }

  const suggestionsPanel = document.getElementById("suggestionsPanel");
  if (!suggestionsPanel) return;

  try {
    const res = await apiFetch("/users/suggestions?limit=5");
    const users = res.users || [];
    const listHtml = users.length
      ? users
          .map(
            (u) => `
        <div class="suggestion">
          <a href="profile.html?username=${encodeURIComponent(u.username)}">
            <img class="avatar" src="${escapeHTML(avatarFallbackUrl(u))}" alt="">
          </a>
          <div class="user-meta">
            <a href="profile.html?username=${encodeURIComponent(u.username)}">
              <strong>${escapeHTML(u.username)}</strong>
            </a>
            <small>${escapeHTML(u.headline || "Suggested for you")}</small>
          </div>
          <button type="button" data-follow-user="${escapeHTML(
            u.id
          )}" data-following="false">Follow</button>
        </div>`
          )
          .join("")
      : `<p class="tiny-note">You're all caught up with suggestions.</p>`;

    suggestionsPanel.innerHTML = `
      <div class="panel-heading"><strong>People to discover</strong><a href="explore.html">See all</a></div>
      ${listHtml}
    `;
  } catch {
    // Keep clean state
  }
}

async function loadHomeStories(currentUser) {
  const storiesContainer = document.querySelector(".stories");
  if (!storiesContainer) return;

  try {
    const res = await apiFetch("/stories/feed");
    const groups = res.storyGroups || [];

    const addStoryBtn = `
      <button type="button" class="story" data-open-story>
        <span class="story-ring"><span class="story-plus">+</span></span>Your story
      </button>
    `;

    const groupButtons = groups
      .map((g, idx) => {
        const ringClass = g.hasUnviewed ? "story-ring" : "story-ring viewed";
        const label = g.isSelf ? "Your active" : g.author.username;
        return `
          <button type="button" class="story" data-story-group="${idx}">
            <span class="${ringClass}"><img src="${escapeHTML(
          avatarFallbackUrl(g.author)
        )}" alt="${escapeHTML(g.author.username)}"></span>
            ${escapeHTML(label)}
          </button>
        `;
      })
      .join("");

    storiesContainer.innerHTML = addStoryBtn + groupButtons;

    storiesContainer
      .querySelector("[data-open-story]")
      ?.addEventListener("click", () => openModal("storyModal"));

    storiesContainer.querySelectorAll("[data-story-group]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.storyGroup);
        const group = groups[idx];
        if (group) {
          openStoryViewerModal(group, {
            onStoryDeleted: () => loadHomeStories(currentUser),
          });
        }
      });
    });
  } catch {
    // Ignore
  }
}

async function loadHomeFeed(page = 1) {
  const feedPostsEl = document.getElementById("feedPosts");
  const loadMoreBtn = document.getElementById("loadMoreFeedBtn");
  if (!feedPostsEl) return;

  try {
    const res = await apiFetch(`/posts/feed?page=${page}&limit=10`);
    const posts = res.posts || [];

    if (page === 1) {
      if (posts.length === 0) {
        feedPostsEl.innerHTML = `
          <div class="empty-state">
            <h3>Your feed is quiet right now</h3>
            <p style="margin-bottom:16px">Follow creators on Explore or share your first Aura moment.</p>
            <a href="explore.html" class="primary-btn">Explore Aura ↗</a>
          </div>
        `;
      } else {
        feedPostsEl.innerHTML = posts.map(renderPostCard).join("");
      }
    } else {
      feedPostsEl.insertAdjacentHTML(
        "beforeend",
        posts.map(renderPostCard).join("")
      );
    }

    if (loadMoreBtn) {
      const hasMore = res.pagination && page < res.pagination.totalPages;
      loadMoreBtn.classList.toggle("hidden", !hasMore);
      loadMoreBtn.onclick = () => loadHomeFeed(page + 1);
    }
  } catch (err) {
    feedPostsEl.innerHTML = `<div class="empty-state"><p>${escapeHTML(
      err.message || "Could not load feed."
    )}</p></div>`;
  }
}

async function initExplorePage() {
  const grid = document.getElementById("exploreGrid");
  const usersStrip = document.getElementById("exploreUsers");
  const params = new URLSearchParams(window.location.search);
  let currentSort = "recent";
  let currentQuery = params.get("q") || "";

  const searchInput = document.querySelector(".topbar .searchbox input");
  if (searchInput && currentQuery) {
    searchInput.value = currentQuery;
  }

  document.querySelectorAll("[data-explore-sort]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("[data-explore-sort]")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      currentSort = btn.dataset.exploreSort;
      loadExplore();
    });
  });

  bindPostInteractions();

  async function loadExplore() {
    try {
      const [postsRes, usersRes] = await Promise.all([
        apiFetch(
          `/posts/explore?sort=${encodeURIComponent(
            currentSort
          )}&q=${encodeURIComponent(currentQuery)}&limit=24`
        ),
        apiFetch(
          `/users/search?q=${encodeURIComponent(currentQuery)}&limit=8`
        ),
      ]);

      const users = usersRes.users || [];
      if (usersStrip) {
        usersStrip.innerHTML = users.length
          ? users
              .map(
                (u) => `
              <div class="user-list-row">
                <a href="profile.html?username=${encodeURIComponent(
                  u.username
                )}">
                  <img class="avatar" src="${escapeHTML(
                    avatarFallbackUrl(u)
                  )}" alt="">
                </a>
                <div class="user-meta">
                  <a href="profile.html?username=${encodeURIComponent(
                    u.username
                  )}"><strong>${escapeHTML(u.fullName)}</strong></a>
                  <small>@${escapeHTML(u.username)} · ${
                  u.followersCount
                } followers</small>
                </div>
                ${
                  u.isSelf
                    ? ""
                    : `<button type="button" class="soft-btn" data-follow-user="${escapeHTML(
                        u.id
                      )}" data-following="${u.isFollowing}">${
                        u.isFollowing ? "Following" : "Follow"
                      }</button>`
                }
              </div>`
              )
              .join("")
          : `<p class="muted">No matching creators found.</p>`;
      }

      const posts = postsRes.posts || [];
      grid.innerHTML = posts.length
        ? posts
            .map((p) => {
              const firstMedia = p.media?.[0];
              const thumb =
                firstMedia?.mediaType === "VIDEO"
                  ? `<video src="${escapeHTML(
                      firstMedia.url
                    )}" muted playsinline style="width:100%;height:100%;object-fit:cover"></video>`
                  : `<img src="${escapeHTML(
                      optimizeMediaUrl(firstMedia?.url || "", 600)
                    )}" alt="Explore post" loading="lazy" decoding="async">`;
              return `
                <a class="tile" href="post.html?id=${encodeURIComponent(p.id)}">
                  ${thumb}
                  <span class="tile-overlay">♥ ${p.likesCount}　💬 ${p.commentsCount}</span>
                </a>
              `;
            })
            .join("")
        : `<div class="empty-state" style="grid-column:1/-1"><h3>No posts found</h3><p>Try another search or create a post!</p></div>`;
    } catch (err) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><p>${escapeHTML(
        err.message
      )}</p></div>`;
    }
  }

  loadExplore();
}

async function initProfilePage(currentUser, pageHandlers) {
  const params = new URLSearchParams(window.location.search);
  const targetUsername = params.get("username") || currentUser.username;
  let profileData = null;
  let currentTab = "posts";

  bindPostInteractions({
    onFollowToggled: () => loadProfile(),
    onPostDeleted: () => loadProfile(),
  });

  async function loadProfile() {
    try {
      const res = await apiFetch(
        `/users/${encodeURIComponent(targetUsername)}`
      );
      profileData = res.profile;
      renderProfileHeader(profileData);
      loadHighlights(profileData.id, profileData.isOwnProfile);
      loadProfilePosts();
    } catch (err) {
      document.querySelector(".content").innerHTML = `<div class="empty-state"><h3>Profile unavailable</h3><p>${escapeHTML(
        err.message
      )}</p></div>`;
    }
  }

  function renderProfileHeader(p) {
    const coverEl = document.getElementById("profileCover");
    if (coverEl) {
      coverEl.innerHTML = p.coverUrl
        ? `<img src="${escapeHTML(p.coverUrl)}" alt="Cover image">`
        : "";
    }

    const avatarEl = document.getElementById("profileAvatar");
    if (avatarEl) avatarEl.src = avatarFallbackUrl(p);

    const nameEl = document.getElementById("profileFullName");
    if (nameEl) nameEl.textContent = p.fullName;

    const metaEl = document.getElementById("profileMeta");
    if (metaEl) {
      metaEl.textContent = `@${p.username}${
        p.headline ? ` · ${p.headline}` : ""
      }${p.location ? ` · ${p.location}` : ""}`;
    }

    const bioEl = document.getElementById("profileBio");
    if (bioEl) bioEl.textContent = p.bio || "";

    const webEl = document.getElementById("profileWebsite");
    if (webEl) {
      if (p.website) {
        webEl.href = p.website;
        webEl.textContent = p.website.replace(/^https?:\/\//, "");
        webEl.classList.remove("hidden");
      } else {
        webEl.classList.add("hidden");
      }
    }

    document.getElementById("profilePostCount").textContent = p.stats.posts;
    document.getElementById("profileFollowerCount").textContent =
      p.stats.followers;
    document.getElementById("profileFollowingCount").textContent =
      p.stats.following;

    const controls = document.getElementById("profileControls");
    if (controls) {
      if (p.isOwnProfile) {
        controls.innerHTML = `
          <button type="button" class="soft-btn" id="openEditProfileBtn">Edit profile</button>
          <button type="button" class="primary-btn" data-open-create>＋ Create</button>
        `;
        controls
          .querySelector("#openEditProfileBtn")
          ?.addEventListener("click", () => openEditProfileModal(p));
        controls
          .querySelector("[data-open-create]")
          ?.addEventListener("click", () => openModal("createModal"));
      } else {
        controls.innerHTML = `
          <button type="button" class="primary-btn" data-follow-user="${escapeHTML(
            p.id
          )}" data-following="${p.isFollowing}">${
          p.isFollowing ? "Following" : "Follow"
        }</button>
          <a href="messages.html?userId=${encodeURIComponent(
            p.id
          )}" class="soft-btn">Message</a>
        `;
      }
    }

    // Saved tab only visible on own profile
    const savedTabBtn = document.querySelector('[data-profile-tab="saved"]');
    if (savedTabBtn) {
      savedTabBtn.classList.toggle("hidden", !p.isOwnProfile);
    }
  }

  async function loadProfilePosts() {
    const grid = document.getElementById("profileGrid");
    if (!grid || !profileData) return;

    try {
      const endpoint =
        currentTab === "saved"
          ? "/posts/saved?limit=30"
          : `/posts/user/${profileData.id}?limit=30`;
      const res = await apiFetch(endpoint);
      const posts = res.posts || [];

      if (!posts.length) {
        grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><h3>No ${
          currentTab === "saved" ? "saved posts" : "posts"
        } yet</h3></div>`;
        return;
      }

      grid.innerHTML = posts
        .map((p) => {
          const m = p.media?.[0];
          const mediaHtml =
            m?.mediaType === "VIDEO"
              ? `<video src="${escapeHTML(
                  m.url
                )}" muted playsinline style="width:100%;height:100%;object-fit:cover"></video>`
              : `<img src="${escapeHTML(
                  optimizeMediaUrl(m?.url || "", 600)
                )}" alt="Post" loading="lazy" decoding="async">`;
          return `
            <a class="tile" href="post.html?id=${encodeURIComponent(p.id)}">
              ${mediaHtml}
              <span class="tile-overlay">♥ ${p.likesCount}　💬 ${p.commentsCount}</span>
            </a>`;
        })
        .join("");
    } catch (err) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><p>${escapeHTML(
        err.message
      )}</p></div>`;
    }
  }

  async function loadHighlights(userId, isOwner) {
    const bar = document.getElementById("profileHighlights");
    if (!bar) return;

    try {
      const res = await apiFetch(`/stories/highlights/user/${userId}`);
      const highlights = res.highlights || [];

      let html = isOwner
        ? `<button type="button" class="highlight" id="newHighlightBtn"><span class="highlight-ring">＋</span>New</button>`
        : "";

      html += highlights
        .map(
          (h, idx) => `
          <button type="button" class="highlight" data-highlight-idx="${idx}">
            <span class="highlight-ring">
              ${
                h.coverUrl
                  ? `<img src="${escapeHTML(h.coverUrl)}" alt="">`
                  : "✦"
              }
            </span>
            ${escapeHTML(h.title)}
          </button>`
        )
        .join("");

      bar.innerHTML = html;

      bar
        .querySelector("#newHighlightBtn")
        ?.addEventListener("click", openCreateHighlightModal);

      bar.querySelectorAll("[data-highlight-idx]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const h = highlights[Number(btn.dataset.highlightIdx)];
          if (!h) return;
          if (!h.stories?.length) {
            notify(`"${h.title}" has no stories yet.`);
            return;
          }
          openStoryViewerModal(
            {
              author: profileData,
              isSelf: isOwner,
              stories: h.stories,
            },
            { skipViewRecord: true }
          );
        });
      });
    } catch {
      // Ignore
    }
  }

  async function openCreateHighlightModal() {
    const selectList = document.getElementById("highlightStoriesCheckboxes");
    if (selectList) {
      selectList.innerHTML = `<p class="tiny-note">Loading your stories...</p>`;
      openModal("highlightModal");
      try {
        const res = await apiFetch("/stories/mine");
        const stories = res.stories || [];
        selectList.innerHTML = stories.length
          ? stories
              .map(
                (s) => `
              <label style="display:flex;align-items:center;gap:10px;padding:6px 0;font-size:12px">
                <input type="checkbox" name="highlightStoryIds" value="${escapeHTML(
                  s.id
                )}">
                <img src="${escapeHTML(
                  s.mediaUrl
                )}" alt="" style="width:36px;height:36px;border-radius:8px;object-fit:cover">
                <span>${escapeHTML(s.caption || "Story")} (${formatTimeAgo(
                  s.createdAt
                )})</span>
              </label>`
              )
              .join("")
          : `<p class="tiny-note">Upload a story first so you can save it to a highlight.</p>`;
      } catch (err) {
        selectList.innerHTML = `<p class="tiny-note">${escapeHTML(
          err.message
        )}</p>`;
      }
    }
  }

  document
    .getElementById("highlightForm")
    ?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const title = document.getElementById("highlightTitle").value.trim();
      const checked = [
        ...document.querySelectorAll(
          'input[name="highlightStoryIds"]:checked'
        ),
      ].map((el) => el.value);

      if (!title) {
        notify("Enter a title for your highlight.");
        return;
      }

      try {
        await apiFetch("/stories/highlights", {
          method: "POST",
          body: JSON.stringify({ title, storyIds: checked }),
        });
        document.getElementById("highlightForm").reset();
        closeModal(document.getElementById("highlightModal"));
        notify("Highlight created!");
        loadHighlights(profileData.id, true);
      } catch (err) {
        notify(err.message || "Failed to create highlight.");
      }
    });

  function openEditProfileModal(p) {
    document.getElementById("editFullName").value = p.fullName || "";
    document.getElementById("editUsername").value = p.username || "";
    document.getElementById("editHeadline").value = p.headline || "";
    document.getElementById("editBio").value = p.bio || "";
    document.getElementById("editWebsite").value = p.website || "";
    document.getElementById("editLocation").value = p.location || "";
    openModal("editProfileModal");
  }

  document
    .getElementById("editProfileForm")
    ?.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await apiFetch("/users/me/profile", {
          method: "PATCH",
          body: JSON.stringify({
            fullName: document.getElementById("editFullName").value.trim(),
            username: document.getElementById("editUsername").value.trim(),
            headline: document.getElementById("editHeadline").value.trim(),
            bio: document.getElementById("editBio").value.trim(),
            website: document.getElementById("editWebsite").value.trim(),
            location: document.getElementById("editLocation").value.trim(),
          }),
        });
        const newUsername = document
          .getElementById("editUsername")
          .value.trim()
          .toLowerCase();
        closeModal(document.getElementById("editProfileModal"));
        notify("Profile saved!");
        if (newUsername && newUsername !== targetUsername) {
          window.location.href = `profile.html?username=${encodeURIComponent(
            newUsername
          )}`;
          return;
        }
        loadProfile();
      } catch (err) {
        notify(err.message || "Could not update profile.");
      }
    });

  document
    .getElementById("uploadAvatarInput")
    ?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const fd = new FormData();
      fd.append("avatar", file);
      try {
        await apiFetch("/users/me/avatar", { method: "POST", body: fd });
        notify("Profile picture updated!");
        loadProfile();
      } catch (err) {
        notify(err.message || "Avatar upload failed.");
      }
    });

  document
    .getElementById("removeAvatarBtn")
    ?.addEventListener("click", async () => {
      try {
        await apiFetch("/users/me/avatar", { method: "DELETE" });
        notify("Profile picture removed.");
        loadProfile();
      } catch (err) {
        notify(err.message || "Could not remove avatar.");
      }
    });

  document
    .getElementById("uploadCoverInput")
    ?.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const fd = new FormData();
      fd.append("cover", file);
      try {
        await apiFetch("/users/me/cover", { method: "POST", body: fd });
        notify("Cover image updated!");
        loadProfile();
      } catch (err) {
        notify(err.message || "Cover upload failed.");
      }
    });

  document
    .getElementById("removeCoverBtn")
    ?.addEventListener("click", async () => {
      try {
        await apiFetch("/users/me/cover", { method: "DELETE" });
        notify("Cover image removed.");
        loadProfile();
      } catch (err) {
        notify(err.message || "Could not remove cover.");
      }
    });

  // Followers / Following modal
  async function openFollowList(type) {
    if (!profileData) return;
    const titleEl = document.getElementById("followListTitle");
    const bodyEl = document.getElementById("followListBody");
    titleEl.textContent = type === "followers" ? "Followers" : "Following";
    bodyEl.innerHTML = `<p class="muted">Loading...</p>`;
    openModal("followListModal");

    try {
      const res = await apiFetch(`/users/${profileData.id}/${type}`);
      const users = res.users || [];
      bodyEl.innerHTML = users.length
        ? users
            .map(
              (u) => `
            <div class="user-list-row">
              <a href="profile.html?username=${encodeURIComponent(
                u.username
              )}">
                <img class="avatar avatar-sm" src="${escapeHTML(
                  avatarFallbackUrl(u)
                )}" alt="">
              </a>
              <div class="user-meta">
                <a href="profile.html?username=${encodeURIComponent(
                  u.username
                )}"><strong>${escapeHTML(u.fullName)}</strong></a>
                <small>@${escapeHTML(u.username)}</small>
              </div>
              ${
                u.isSelf
                  ? ""
                  : `<button type="button" class="soft-btn" data-follow-user="${escapeHTML(
                      u.id
                    )}" data-following="${u.isFollowing}">${
                      u.isFollowing ? "Following" : "Follow"
                    }</button>`
              }
            </div>`
            )
            .join("")
        : `<p class="muted">No ${type} yet.</p>`;
    } catch (err) {
      bodyEl.innerHTML = `<p class="muted">${escapeHTML(err.message)}</p>`;
    }
  }

  document
    .getElementById("openFollowersBtn")
    ?.addEventListener("click", () => openFollowList("followers"));
  document
    .getElementById("openFollowingBtn")
    ?.addEventListener("click", () => openFollowList("following"));

  // Tabs
  document.querySelectorAll("[data-profile-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document
        .querySelectorAll("[data-profile-tab]")
        .forEach((b) => b.classList.toggle("active", b === btn));
      currentTab = btn.dataset.profileTab;
      loadProfilePosts();
    });
  });

  pageHandlers.onPostCreated = () => loadProfile();
  loadProfile();
}

async function initNotificationsPage() {
  const listEl = document.getElementById("notificationList");
  const markAllBtn = document.querySelector("[data-mark-read]");

  bindPostInteractions();

  function formatNotifText(n) {
    if (n.type === "LIKE") return "liked your post.";
    if (n.type === "COMMENT")
      return `commented: “${escapeHTML(n.message || "")}”`;
    if (n.type === "FOLLOW") return "started following you.";
    if (n.type === "STORY_VIEW") return "viewed your story.";
    return escapeHTML(n.message || "interacted with you.");
  }

  async function loadNotifications() {
    try {
      const res = await apiFetch("/notifications?limit=40");
      const items = res.notifications || [];
      updateUnreadNotificationBadge(res.unreadCount || 0);

      if (!items.length) {
        listEl.innerHTML = `<div class="empty-state" style="border:0"><h3>No notifications yet</h3><p>Activity from likes, comments, and followers will show up here.</p></div>`;
        return;
      }

      listEl.innerHTML = items
        .map(
          (n) => `
          <div class="notification ${n.isRead ? "" : "unread"}" data-notif-id="${escapeHTML(
            n.id
          )}">
            <a href="profile.html?username=${encodeURIComponent(
              n.actor.username
            )}">
              <img class="avatar" src="${escapeHTML(
                avatarFallbackUrl(n.actor)
              )}" alt="">
            </a>
            <p>
              <a href="profile.html?username=${encodeURIComponent(
                n.actor.username
              )}"><strong>${escapeHTML(n.actor.username)}</strong></a>
              ${formatNotifText(n)}
              <small>${formatTimeAgo(n.createdAt)}</small>
            </p>
            ${
              n.post
                ? `<a href="post.html?id=${encodeURIComponent(
                    n.post.id
                  )}"><img class="avatar" src="${escapeHTML(
                    n.post.thumbnailUrl || ""
                  )}" alt="Post"></a>`
                : `<button type="button" data-follow-user="${escapeHTML(
                    n.actor.id
                  )}" data-following="${n.actor.isFollowing}">${
                    n.actor.isFollowing ? "Following" : "Follow back"
                  }</button>`
            }
          </div>`
        )
        .join("");

      listEl.querySelectorAll("[data-notif-id]").forEach((row) => {
        row.addEventListener("click", async () => {
          if (!row.classList.contains("unread")) return;
          try {
            await apiFetch(`/notifications/${row.dataset.notifId}/read`, {
              method: "PATCH",
            });
            row.classList.remove("unread");
            updateUnreadNotificationBadge();
          } catch {
            // Ignore
          }
        });
      });
    } catch (err) {
      listEl.innerHTML = `<div class="empty-state"><p>${escapeHTML(
        err.message
      )}</p></div>`;
    }
  }

  markAllBtn?.addEventListener("click", async () => {
    try {
      await apiFetch("/notifications/read-all", { method: "PATCH" });
      listEl
        .querySelectorAll(".notification.unread")
        .forEach((n) => n.classList.remove("unread"));
      updateUnreadNotificationBadge(0);
      notify("All notifications marked as read.");
    } catch (err) {
      notify(err.message || "Could not mark notifications as read.");
    }
  });

  loadNotifications();
}

async function initMessagesPage(currentUser) {
  const convList = document.getElementById("conversationList");
  const chatMessages = document.getElementById("chatMessages");
  const chatForm = document.getElementById("chatForm");
  const chatInput = document.getElementById("chatInput");
  const chatAvatar = document.getElementById("chatAvatar");
  const chatName = document.getElementById("chatName");
  const params = new URLSearchParams(window.location.search);
  let activePeerId = params.get("userId") || null;
  let hasExplicitPeer = Boolean(activePeerId);
  let threadRequestId = 0;
  let suggestedUsers = [];

  async function loadConversations(includeSuggestions = false, isBackgroundRefresh = false) {
    try {
      const [convRes, suggRes] = await Promise.all([
        apiFetch("/messages/conversations", { cache: "no-store" }),
        includeSuggestions
          ? apiFetch("/users/search?limit=8")
          : Promise.resolve({ users: suggestedUsers }),
      ]);
      const convs = convRes.conversations || [];
      if (includeSuggestions) suggestedUsers = suggRes.users || [];
      const existingIds = new Set(convs.map((c) => c.user.id));
      const extraUsers = suggestedUsers.filter(
        (u) => u.id !== currentUser.id && !existingIds.has(u.id)
      );

      const items = [
        ...convs.map((c) => ({
          user: c.user,
          subtitle: c.lastMessage.content,
        })),
        ...extraUsers.map((u) => ({
          user: u,
          subtitle: `@${u.username} · Start a conversation`,
        })),
      ];

      if (
        items.length &&
        (!activePeerId ||
          (!hasExplicitPeer && convs.length && !existingIds.has(activePeerId)))
      ) {
        activePeerId = items[0].user.id;
      }

      if (convList) {
        const itemsKey = JSON.stringify(
          items.map((item) => [
            item.user.id,
            item.user.username,
            item.subtitle,
            item.user.id === activePeerId,
          ])
        );
        if (convList.dataset.itemsKey !== itemsKey) {
          convList.dataset.itemsKey = itemsKey;
          convList.innerHTML = items.length
            ? items
                .map(
                  (item) => `
              <button type="button" class="conversation ${
                item.user.id === activePeerId ? "active" : ""
              }" data-peer-id="${escapeHTML(item.user.id)}">
                <img class="avatar" src="${escapeHTML(
                  avatarFallbackUrl(item.user)
                )}" alt="">
                <div class="user-meta">
                  <strong>${escapeHTML(item.user.username)}</strong>
                  <p>${escapeHTML(item.subtitle)}</p>
                </div>
              </button>`
                )
                .join("")
            : `<p class="tiny-note" style="padding:16px">No users available to message yet.</p>`;

          convList.querySelectorAll("[data-peer-id]").forEach((btn) => {
            btn.addEventListener("click", () => {
              activePeerId = btn.dataset.peerId;
              hasExplicitPeer = true;
              convList
                .querySelectorAll(".conversation")
                .forEach((b) => b.classList.toggle("active", b === btn));
              loadThread(activePeerId);
            });
          });
        }
      }

      if (activePeerId) {
        loadThread(activePeerId, isBackgroundRefresh);
      }
    } catch (err) {
      if (isBackgroundRefresh) {
        console.error("Could not refresh conversations.", err);
      } else {
        chatMessages.innerHTML = `<p class="muted">${escapeHTML(err.message)}</p>`;
      }
    }
  }

  function renderMessage(message, peerId) {
    return `
      <div class="message-entry ${message.isMine ? "mine" : ""}" data-message-id="${escapeHTML(message.id)}">
        <div class="bubble ${message.isMine ? "mine" : ""}">${escapeHTML(message.content)}</div>
        <details class="message-options">
          <summary aria-label="Message options">⋯</summary>
          <div class="message-options-menu">
            <button type="button" data-message-delete data-peer-id="${escapeHTML(peerId)}" data-message-id="${escapeHTML(message.id)}" data-delete-for="me">Delete for me</button>
            ${
              message.isMine
                ? `<button type="button" data-message-delete data-peer-id="${escapeHTML(peerId)}" data-message-id="${escapeHTML(message.id)}" data-delete-for="everyone">Delete for everyone</button>`
                : ""
            }
          </div>
        </details>
      </div>`;
  }

  async function loadThread(peerId, isBackgroundRefresh = false) {
    const requestId = ++threadRequestId;
    try {
      const res = await apiFetch(`/messages/${peerId}`, { cache: "no-store" });
      if (requestId !== threadRequestId || peerId !== activePeerId) return;
      if (chatAvatar) chatAvatar.src = avatarFallbackUrl(res.peer);
      if (chatName) chatName.textContent = res.peer.username;
      const msgs = res.messages || [];
      const currentIds = Array.from(
        chatMessages.querySelectorAll(".message-entry"),
        (message) => message.dataset.messageId
      );
      const hasNewMessages =
        currentIds.length !== msgs.length ||
        msgs.some((message, index) => message.id !== currentIds[index]);

      if (hasNewMessages) {
        const wasAtBottom =
          chatMessages.scrollHeight - chatMessages.scrollTop <=
          chatMessages.clientHeight + 20;
        chatMessages.innerHTML = msgs.length
          ? msgs.map((message) => renderMessage(message, peerId)).join("")
          : `<p class="muted" style="margin:auto">Say hello to @${escapeHTML(
              res.peer.username
            )}!</p>`;
        if (!isBackgroundRefresh || wasAtBottom) {
          chatMessages.scrollTop = chatMessages.scrollHeight;
        }
      }

      const activeConversation = Array.from(
        convList?.querySelectorAll("[data-peer-id]") || []
      )
        .find((button) => button.dataset.peerId === peerId)
        ?.querySelector("p");
      if (activeConversation && msgs.length) {
        activeConversation.textContent = msgs[msgs.length - 1].content;
      }
    } catch (err) {
      if (isBackgroundRefresh) {
        console.error("Could not refresh messages.", err);
      } else {
        notify(err.message || "Could not load messages.");
      }
    }
  }

  chatForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const content = chatInput.value.trim();
    if (!content || !activePeerId) return;
    try {
      const res = await apiFetch(`/messages/${activePeerId}`, {
        method: "POST",
        body: JSON.stringify({ content }),
      });
      const empty = chatMessages.querySelector("p.muted");
      if (empty) empty.remove();
      chatMessages.insertAdjacentHTML(
        "beforeend",
        renderMessage({ ...res.message, isMine: true }, activePeerId)
      );
      chatInput.value = "";
      chatMessages.scrollTop = chatMessages.scrollHeight;
      loadConversations(false, true);
    } catch (err) {
      notify(err.message || "Could not send message.");
    }
  });

  let longPressTimer = null;
  let longPressStart = null;
  let ignoreContextMenuUntil = 0;

  function cancelMessageLongPress() {
    if (longPressTimer !== null) {
      window.clearTimeout(longPressTimer);
      longPressTimer = null;
    }
    longPressStart = null;
  }

  chatMessages.addEventListener("pointerdown", (event) => {
    if (event.pointerType !== "touch" || event.target.closest(".message-options")) {
      return;
    }

    const entry = event.target.closest(".message-entry");
    if (!entry) return;

    longPressStart = { x: event.clientX, y: event.clientY };
    longPressTimer = window.setTimeout(() => {
      const options = entry.querySelector(".message-options");
      if (options) {
        chatMessages
          .querySelectorAll(".message-options[open]")
          .forEach((openOptions) => {
            openOptions.open = false;
          });
        options.open = true;
        ignoreContextMenuUntil = Date.now() + 1000;
      }
      longPressTimer = null;
      longPressStart = null;
    }, 500);
  });

  chatMessages.addEventListener("pointermove", (event) => {
    if (!longPressStart) return;
    if (
      Math.abs(event.clientX - longPressStart.x) > 10 ||
      Math.abs(event.clientY - longPressStart.y) > 10
    ) {
      cancelMessageLongPress();
    }
  });
  window.addEventListener("pointerup", cancelMessageLongPress);
  window.addEventListener("pointercancel", cancelMessageLongPress);
  chatMessages.addEventListener("contextmenu", (event) => {
    if (
      window.matchMedia("(max-width: 700px)").matches &&
      event.target.closest(".message-entry") &&
      (longPressTimer !== null || Date.now() < ignoreContextMenuUntil)
    ) {
      event.preventDefault();
    }
  });

  chatMessages.addEventListener("click", async (event) => {
    const button = event.target.closest("[data-message-delete]");
    if (!button) return;

    const { peerId, messageId, deleteFor } = button.dataset;
    if (
      deleteFor === "everyone" &&
      !window.confirm("Delete this message for everyone?")
    ) {
      return;
    }

    button.disabled = true;
    try {
      await apiFetch(`/messages/${peerId}/${messageId}`, {
        method: "DELETE",
        body: JSON.stringify({ deleteFor }),
      });
      await loadConversations(false, true);
      notify(
        deleteFor === "everyone"
          ? "Message deleted for everyone."
          : "Message deleted for you."
      );
    } catch (err) {
      button.disabled = false;
      notify(err.message || "Could not delete message.");
    }
  });

  loadConversations(true);
  window.setInterval(() => {
    if (document.visibilityState === "visible") {
      loadConversations(false, true);
    }
  }, 5000);
}

async function initPostDetailPage(container) {
  const params = new URLSearchParams(window.location.search);
  const idOrSlug = params.get("id") || params.get("slug");
  if (!idOrSlug) {
    container.innerHTML = `<div class="empty-state"><h3>Post not specified</h3></div>`;
    return;
  }

  bindPostInteractions({
    onPostDeleted: () => {
      window.location.href = "home.html";
    },
  });

  try {
    const res = await apiFetch(`/posts/${encodeURIComponent(idOrSlug)}`);
    const post = res.post;
    container.innerHTML = `
      <div class="post-detail-wrap" data-post-id="${escapeHTML(
        post.id
      )}" data-share-slug="${escapeHTML(post.shareSlug)}">
        <div>${renderPostMedia(post.media)}</div>
        <div class="post-detail-side">
          <header class="post-head" style="border-bottom:1px solid var(--border)">
            <a href="profile.html?username=${encodeURIComponent(
              post.author.username
            )}">
              <img class="avatar" src="${escapeHTML(
                avatarFallbackUrl(post.author)
              )}" alt="">
            </a>
            <div class="user-meta">
              <a href="profile.html?username=${encodeURIComponent(
                post.author.username
              )}"><strong>${escapeHTML(post.author.username)}</strong></a>
              <small>${
                post.location ? `${escapeHTML(post.location)} · ` : ""
              }${formatTimeAgo(post.createdAt)}</small>
            </div>
            <button type="button" class="more-btn" data-post-menu-toggle>···</button>
            <div class="post-menu">
              <button type="button" data-share>Copy share link</button>
              ${
                post.isOwner
                  ? `<button type="button" data-edit-post="${escapeHTML(
                      post.id
                    )}">Edit caption</button>
                     <button type="button" class="danger" data-delete-post="${escapeHTML(
                       post.id
                     )}">Delete post</button>`
                  : ""
              }
            </div>
          </header>
          <div class="post-detail-comments">
            ${
              post.caption
                ? `<p data-post-caption style="margin-bottom:14px;font-size:13px"><strong>${escapeHTML(
                    post.author.username
                  )}</strong> <span>${escapeHTML(post.caption)}</span></p>`
                : ""
            }
            <div class="comments-list">
              ${(post.comments || [])
                .map((c) => renderCommentItem(c, post.id))
                .join("")}
            </div>
          </div>
          <div style="border-top:1px solid var(--border);padding-bottom:12px">
            <div class="post-actions">
              <button type="button" class="${
                post.isLiked ? "liked" : ""
              }" data-like>${post.isLiked ? "♥" : "♡"}</button>
              <button type="button" data-share>↗</button>
              <span class="spacer"></span>
              <button type="button" class="${
                post.isSaved ? "saved" : ""
              }" data-save>${post.isSaved ? "▣" : "♧"}</button>
            </div>
            <div style="padding:0 17px">
              <strong class="like-count" style="font-size:12px">${Number(
                post.likesCount
              ).toLocaleString()} likes</strong>
              <div class="comment-row">
                <input placeholder="Add a comment..." aria-label="Add a comment" maxlength="1000">
                <button type="button" data-comment-send>Post</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><h3>Post not found</h3><p>${escapeHTML(
      err.message
    )}</p></div>`;
  }
}
