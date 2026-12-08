"use strict";

import {
  apiFetch,
  clearAuthSession,
  escapeHTML,
  avatarFallbackUrl,
  optimizeMediaUrl,
  formatTimeAgo,
  notify,
} from "./api.js";

export function openModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
  }
}

export function closeModal(el) {
  if (!el) return;
  el.classList.remove("open");
  el.setAttribute("aria-hidden", "true");
}

export function initModalChrome() {
  document.querySelectorAll("[data-open-create]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      openModal("createModal");
    });
  });

  document.querySelectorAll("[data-open-story]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      openModal("storyModal");
    });
  });

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      closeModal(btn.closest(".modal-backdrop"));
    });
  });

  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal(backdrop);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      document.querySelectorAll(".modal-backdrop.open").forEach(closeModal);
    }
  });
}

export function initAppShell(currentUser, callbacks = {}) {
  initModalChrome();

  // Populate sidebar & right-rail mini profile
  document.querySelectorAll(".profile-mini").forEach((box) => {
    const img = box.querySelector("img");
    const nameEl = box.querySelector(".user-meta strong");
    const handleEl = box.querySelector(".user-meta small");
    if (img) img.src = avatarFallbackUrl(currentUser);
    if (nameEl) nameEl.textContent = currentUser.fullName;
    if (handleEl) handleEl.textContent = `@${currentUser.username}`;
    box.style.cursor = "pointer";
    box.addEventListener("click", () => {
      window.location.href = "profile.html";
    });
  });

  // Add logout button & admin link (if admin) into .side-bottom
  const sideBottom = document.querySelector(".side-bottom");
  if (sideBottom && !sideBottom.querySelector("[data-logout]")) {
    if (currentUser.role === "ADMIN") {
      const adminLink = document.createElement("a");
      adminLink.href = "admin.html";
      adminLink.className = "soft-btn";
      adminLink.style.width = "100%";
      adminLink.textContent = "Admin Dashboard";
      sideBottom.appendChild(adminLink);
    }

    const logoutBtn = document.createElement("button");
    logoutBtn.type = "button";
    logoutBtn.className = "logout-btn";
    logoutBtn.setAttribute("data-logout", "true");
    logoutBtn.innerHTML = `<span>Sign out</span>`;
    logoutBtn.addEventListener("click", async () => {
      try {
        await apiFetch("/auth/logout", { method: "POST" });
      } catch {
        // Proceed with local cleanup
      }
      clearAuthSession();
      window.location.href = "login.html";
    });
    sideBottom.appendChild(logoutBtn);
  }

  // Unread notifications badge
  updateUnreadNotificationBadge(currentUser.stats?.unreadNotifications);

  // Live search dropdown
  initTopbarSearch();

  // Create Post form
  initCreatePostModal(callbacks.onPostCreated);

  // Add Story form
  initCreateStoryModal(callbacks.onStoryCreated);
}

export async function updateUnreadNotificationBadge(initialCount) {
  let count = initialCount;
  if (typeof count !== "number") {
    try {
      const res = await apiFetch("/notifications/unread-count");
      count = res.unreadCount || 0;
    } catch {
      return;
    }
  }

  document.querySelectorAll('a[href="notifications.html"]').forEach((link) => {
    const existing = link.querySelector(".nav-badge, .icon-badge");
    if (existing) existing.remove();
    if (count > 0) {
      const badge = document.createElement("span");
      badge.className = link.classList.contains("icon-btn")
        ? "icon-badge"
        : "nav-badge";
      badge.textContent = count > 99 ? "99+" : String(count);
      link.appendChild(badge);
    }
  });
}

function initTopbarSearch() {
  const searchInput = document.querySelector(".topbar .searchbox input");
  if (!searchInput) return;

  const searchBox = searchInput.closest(".searchbox");
  if (!searchBox) return;

  let wrap = searchBox.parentElement;
  if (!wrap.classList.contains("search-wrap")) {
    wrap = document.createElement("div");
    wrap.className = "search-wrap";
    searchBox.parentNode.insertBefore(wrap, searchBox);
    wrap.appendChild(searchBox);
  }

  const dropdown = document.createElement("div");
  dropdown.className = "search-dropdown";
  wrap.appendChild(dropdown);

  let timer;
  searchInput.addEventListener("input", () => {
    clearTimeout(timer);
    const q = searchInput.value.trim();
    if (!q) {
      dropdown.classList.remove("open");
      dropdown.innerHTML = "";
      return;
    }

    timer = setTimeout(async () => {
      try {
        const res = await apiFetch(
          `/users/search?q=${encodeURIComponent(q)}&limit=6`
        );
        const users = res.users || [];
        if (users.length === 0) {
          dropdown.innerHTML = `<div class="search-item"><span class="muted">No users found for "${escapeHTML(
            q
          )}"</span></div>`;
        } else {
          dropdown.innerHTML =
            users
              .map(
                (u) => `
              <a class="search-item" href="profile.html?username=${encodeURIComponent(
                u.username
              )}">
                <img class="avatar avatar-sm" src="${escapeHTML(
                  avatarFallbackUrl(u)
                )}" alt="">
                <div class="user-meta">
                  <strong>${escapeHTML(u.fullName)}</strong>
                  <small>@${escapeHTML(u.username)}</small>
                </div>
              </a>`
              )
              .join("") +
            `<a class="search-item" href="explore.html?q=${encodeURIComponent(
              q
            )}"><span style="color:var(--cyan);font-size:12px;font-weight:700">Search posts for "${escapeHTML(
              q
            )}" →</span></a>`;
        }
        dropdown.classList.add("open");
      } catch {
        dropdown.classList.remove("open");
      }
    }, 260);
  });

  document.addEventListener("click", (e) => {
    if (!wrap.contains(e.target)) {
      dropdown.classList.remove("open");
    }
  });
}

function initCreatePostModal(onPostCreated) {
  const form = document.getElementById("createForm");
  const fileInput = document.getElementById("postFile");
  const preview = document.getElementById("postPreview");
  const captionInput = document.getElementById("postCaption");
  const locationInput = document.getElementById("postLocation");
  if (!form || !fileInput) return;

  fileInput.multiple = true;

  fileInput.addEventListener("change", () => {
    const files = [...(fileInput.files || [])];
    if (!files.length) {
      if (preview) preview.hidden = true;
      return;
    }
    const first = files[0];
    if (preview && first.type.startsWith("image/")) {
      preview.src = URL.createObjectURL(first);
      preview.hidden = false;
    } else if (preview) {
      preview.hidden = true;
    }
    if (files.length > 1) {
      notify(`${files.length} files selected for carousel post.`);
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const files = [...(fileInput.files || [])];
    if (files.length === 0) {
      notify("Please select at least one photo or video.");
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = "Uploading...";

    try {
      const fd = new FormData();
      files.forEach((f) => fd.append("media", f));
      fd.append("caption", captionInput?.value.trim() || "");
      if (locationInput?.value.trim()) {
        fd.append("location", locationInput.value.trim());
      }

      const res = await apiFetch("/posts", {
        method: "POST",
        body: fd,
      });

      form.reset();
      if (preview) preview.hidden = true;
      closeModal(document.getElementById("createModal"));
      notify(res.message || "Post shared!");

      if (typeof onPostCreated === "function" && res.post) {
        onPostCreated(res.post);
      }
    } catch (err) {
      notify(err.message || "Failed to create post.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });
}

function initCreateStoryModal(onStoryCreated) {
  const form = document.getElementById("storyForm");
  const fileInput = document.getElementById("storyFile");
  const preview = document.getElementById("storyPreview");
  const captionInput = document.getElementById("storyCaption");
  if (!form || !fileInput) return;

  fileInput.setAttribute("accept", "image/*,video/*");

  fileInput.addEventListener("change", () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    if (preview && f.type.startsWith("image/")) {
      preview.src = URL.createObjectURL(f);
      preview.hidden = false;
    } else if (preview) {
      preview.hidden = true;
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const file = fileInput.files?.[0];
    if (!file) {
      notify("Choose an image or video for your story.");
      return;
    }

    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    const origText = submitBtn.textContent;
    submitBtn.textContent = "Sharing story...";

    try {
      const fd = new FormData();
      fd.append("media", file);
      if (captionInput?.value.trim()) {
        fd.append("caption", captionInput.value.trim());
      }

      const res = await apiFetch("/stories", {
        method: "POST",
        body: fd,
      });

      form.reset();
      if (preview) preview.hidden = true;
      closeModal(document.getElementById("storyModal"));
      notify(res.message || "Story uploaded!");

      if (typeof onStoryCreated === "function") {
        onStoryCreated(res.story);
      }
    } catch (err) {
      notify(err.message || "Failed to upload story.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origText;
    }
  });
}

export function renderCommentItem(comment, postId) {
  const author = comment.author || {};
  return `
    <div class="comment-item" data-comment-id="${escapeHTML(comment.id)}">
      <a href="profile.html?username=${encodeURIComponent(author.username || "")}">
        <img class="avatar" src="${escapeHTML(avatarFallbackUrl(author))}" alt="">
      </a>
      <div class="comment-item-body">
        <a href="profile.html?username=${encodeURIComponent(
          author.username || ""
        )}"><strong>${escapeHTML(author.username || "user")}</strong></a>
        <span> ${escapeHTML(comment.content)}</span>
        <small class="muted" style="margin-left:6px">${formatTimeAgo(
          comment.createdAt
        )}</small>
      </div>
      ${
        comment.isOwner
          ? `<button type="button" class="comment-delete-btn" data-delete-comment="${escapeHTML(
              comment.id
            )}" data-post-id="${escapeHTML(postId)}" title="Delete comment">✕</button>`
          : ""
      }
    </div>
  `;
}

export function renderPostMedia(mediaList = []) {
  if (!mediaList.length) return "";
  const slides = mediaList
    .map((m) => {
      if (m.mediaType === "VIDEO") {
        return `<div class="post-carousel-slide"><video class="post-video" src="${escapeHTML(
          m.url
        )}" controls playsinline preload="metadata"></video></div>`;
      }
      return `<div class="post-carousel-slide"><img class="post-image" src="${escapeHTML(
        optimizeMediaUrl(m.url, 1080)
      )}" alt="Aura post media" loading="lazy" decoding="async"></div>`;
    })
    .join("");

  const hasMultiple = mediaList.length > 1;
  return `
    <div class="post-media-stage" data-carousel-index="0" data-carousel-count="${
      mediaList.length
    }">
      <div class="post-carousel-track">${slides}</div>
      ${
        hasMultiple
          ? `<button type="button" class="carousel-btn prev" data-carousel-prev aria-label="Previous media">‹</button>
             <button type="button" class="carousel-btn next" data-carousel-next aria-label="Next media">›</button>
             <div class="carousel-dots">${mediaList
               .map(
                 (_, idx) =>
                   `<button type="button" class="carousel-dot ${
                     idx === 0 ? "active" : ""
                   }" data-carousel-dot="${idx}" aria-label="Slide ${
                     idx + 1
                   }"></button>`
               )
               .join("")}</div>`
          : ""
      }
    </div>
  `;
}

export function renderPostCard(post) {
  const author = post.author || {};
  const commentsHtml = (post.recentComments || [])
    .map((c) => renderCommentItem(c, post.id))
    .join("");

  return `
    <article class="post-card" data-post-id="${escapeHTML(
      post.id
    )}" data-share-slug="${escapeHTML(post.shareSlug || post.id)}">
      <header class="post-head">
        <a href="profile.html?username=${encodeURIComponent(
          author.username || ""
        )}">
          <img class="avatar" src="${escapeHTML(
            avatarFallbackUrl(author)
          )}" alt="${escapeHTML(author.username || "")}">
        </a>
        <div class="user-meta">
          <a href="profile.html?username=${encodeURIComponent(
            author.username || ""
          )}"><strong>${escapeHTML(author.username || "user")}</strong></a>
          <small>${
            post.location ? `${escapeHTML(post.location)} · ` : ""
          }${formatTimeAgo(post.createdAt)}</small>
        </div>
        <button type="button" class="more-btn" aria-label="More options" data-post-menu-toggle>···</button>
        <div class="post-menu">
          <button type="button" data-open-post-detail="${escapeHTML(
            post.id
          )}">View post</button>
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

      ${renderPostMedia(post.media)}

      <div class="post-actions">
        <button type="button" class="${
          post.isLiked ? "liked" : ""
        }" data-like aria-label="Like post">${
    post.isLiked ? "♥" : "♡"
  }</button>
        <button type="button" data-comments aria-label="Show comments">◯</button>
        <button type="button" data-share aria-label="Share post">↗</button>
        <span class="spacer"></span>
        <button type="button" class="${
          post.isSaved ? "saved" : ""
        }" data-save aria-label="Save post">${
    post.isSaved ? "▣" : "♧"
  }</button>
      </div>

      <div class="post-copy">
        <strong class="like-count">${Number(
          post.likesCount || 0
        ).toLocaleString()} likes</strong>
        ${
          post.caption
            ? `<p data-post-caption><strong>${escapeHTML(
                author.username || ""
              )}</strong> <span>${escapeHTML(post.caption)}</span></p>`
            : ""
        }
        <p class="muted" style="cursor:pointer" data-comments-link>
          ${
            post.commentsCount > 0
              ? `View all ${post.commentsCount} comments`
              : "Add a comment"
          }
        </p>
      </div>

      <div class="comments">
        <div class="comments-list">${commentsHtml}</div>
        <div class="comment-row">
          <input placeholder="Add a comment..." aria-label="Add a comment" maxlength="1000">
          <button type="button" data-comment-send>Post</button>
        </div>
      </div>
    </article>
  `;
}

export function bindPostInteractions(options = {}) {
  if (document.body.dataset.postInteractionsBound === "true") return;
  document.body.dataset.postInteractionsBound = "true";

  // Ensure edit caption modal exists
  if (!document.getElementById("editPostModal")) {
    document.body.insertAdjacentHTML(
      "beforeend",
      `
      <div class="modal-backdrop" id="editPostModal" aria-hidden="true">
        <section class="modal" role="dialog" aria-modal="true" aria-labelledby="editPostTitle">
          <header class="modal-head">
            <h2 id="editPostTitle">Edit post</h2>
            <button type="button" class="icon-btn" data-close-modal aria-label="Close">×</button>
          </header>
          <form class="modal-body" id="editPostForm">
            <input type="hidden" id="editPostId">
            <label class="field-label">Caption
              <textarea id="editPostCaption" placeholder="Write a caption..."></textarea>
            </label>
            <label class="field-label">Location
              <input type="text" id="editPostLocation" placeholder="Add location (optional)">
            </label>
            <button class="primary-btn" type="submit">Save changes</button>
          </form>
        </section>
      </div>
      `
    );
    initModalChrome();
  }

  document
    .getElementById("editPostForm")
    ?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const postId = document.getElementById("editPostId").value;
      const caption = document.getElementById("editPostCaption").value.trim();
      const location = document.getElementById("editPostLocation").value.trim();
      try {
        const res = await apiFetch(`/posts/${postId}`, {
          method: "PATCH",
          body: JSON.stringify({ caption, location }),
        });
        const card = document.querySelector(`[data-post-id="${postId}"]`);
        if (card && res.post) {
          const capEl = card.querySelector("[data-post-caption] span");
          if (capEl) capEl.textContent = res.post.caption || "";
          else if (res.post.caption) {
            const copy = card.querySelector(".post-copy");
            copy?.insertAdjacentHTML(
              "beforeend",
              `<p data-post-caption><strong>${escapeHTML(
                res.post.author.username
              )}</strong> <span>${escapeHTML(res.post.caption)}</span></p>`
            );
          }
        }
        closeModal(document.getElementById("editPostModal"));
        notify("Post updated.");
        if (typeof options.onPostUpdated === "function" && res.post) {
          options.onPostUpdated(res.post);
        }
      } catch (err) {
        notify(err.message || "Failed to update post.");
      }
    });

  document.addEventListener("click", async (e) => {
    // Close open post menus when clicking elsewhere
    if (!e.target.closest(".post-head")) {
      document
        .querySelectorAll(".post-menu.open")
        .forEach((m) => m.classList.remove("open"));
    }

    const menuToggle = e.target.closest("[data-post-menu-toggle]");
    if (menuToggle) {
      const menu = menuToggle.parentElement.querySelector(".post-menu");
      document.querySelectorAll(".post-menu.open").forEach((m) => {
        if (m !== menu) m.classList.remove("open");
      });
      menu?.classList.toggle("open");
      return;
    }

    const openDetailBtn = e.target.closest("[data-open-post-detail]");
    if (openDetailBtn) {
      const id = openDetailBtn.dataset.openPostDetail;
      window.location.href = `post.html?id=${encodeURIComponent(id)}`;
      return;
    }

    const editBtn = e.target.closest("[data-edit-post]");
    if (editBtn) {
      const postId = editBtn.dataset.editPost;
      const card = editBtn.closest(".post-card");
      const currentCaption =
        card?.querySelector("[data-post-caption] span")?.textContent || "";
      document.getElementById("editPostId").value = postId;
      document.getElementById("editPostCaption").value = currentCaption;
      document.getElementById("editPostLocation").value = "";
      editBtn.closest(".post-menu")?.classList.remove("open");
      openModal("editPostModal");
      return;
    }

    const deletePostBtn = e.target.closest("[data-delete-post]");
    if (deletePostBtn) {
      const postId = deletePostBtn.dataset.deletePost;
      if (!window.confirm("Delete this post permanently?")) return;
      try {
        await apiFetch(`/posts/${postId}`, { method: "DELETE" });
        const card = document.querySelector(`[data-post-id="${postId}"]`);
        card?.remove();
        notify("Post deleted.");
        if (typeof options.onPostDeleted === "function") {
          options.onPostDeleted(postId);
        }
      } catch (err) {
        notify(err.message || "Failed to delete post.");
      }
      return;
    }

    // Carousel navigation
    const prevBtn = e.target.closest("[data-carousel-prev]");
    const nextBtn = e.target.closest("[data-carousel-next]");
    const dotBtn = e.target.closest("[data-carousel-dot]");
    if (prevBtn || nextBtn || dotBtn) {
      const stage = e.target.closest(".post-media-stage");
      const count = Number(stage.dataset.carouselCount || 1);
      let idx = Number(stage.dataset.carouselIndex || 0);
      if (prevBtn) idx = (idx - 1 + count) % count;
      if (nextBtn) idx = (idx + 1) % count;
      if (dotBtn) idx = Number(dotBtn.dataset.carouselDot);
      stage.dataset.carouselIndex = String(idx);
      const track = stage.querySelector(".post-carousel-track");
      if (track) track.style.transform = `translateX(-${idx * 100}%)`;
      stage.querySelectorAll(".carousel-dot").forEach((d, i) => {
        d.classList.toggle("active", i === idx);
      });
      return;
    }

    // Like / Unlike
    const likeBtn = e.target.closest("[data-like]");
    if (likeBtn) {
      const card = likeBtn.closest("[data-post-id]");
      const postId = card?.dataset.postId;
      if (!postId) return;
      const wasLiked = likeBtn.classList.contains("liked");
      try {
        const res = await apiFetch(`/posts/${postId}/like`, {
          method: wasLiked ? "DELETE" : "POST",
        });
        likeBtn.classList.toggle("liked", res.isLiked);
        likeBtn.textContent = res.isLiked ? "♥" : "♡";
        const countEl = card.querySelector(".like-count");
        if (countEl) {
          countEl.textContent = `${Number(res.likesCount).toLocaleString()} likes`;
        }
      } catch (err) {
        notify(err.message || "Failed to update like.");
      }
      return;
    }

    // Save / Unsave
    const saveBtn = e.target.closest("[data-save]");
    if (saveBtn) {
      const card = saveBtn.closest("[data-post-id]");
      const postId = card?.dataset.postId;
      if (!postId) return;
      const wasSaved = saveBtn.classList.contains("saved");
      try {
        const res = await apiFetch(`/posts/${postId}/save`, {
          method: wasSaved ? "DELETE" : "POST",
        });
        saveBtn.classList.toggle("saved", res.isSaved);
        saveBtn.textContent = res.isSaved ? "▣" : "♧";
        notify(res.message);
      } catch (err) {
        notify(err.message || "Failed to update saved status.");
      }
      return;
    }

    // Toggle comments & load full comments list
    const commentsTrigger = e.target.closest(
      "[data-comments], [data-comments-link]"
    );
    if (commentsTrigger) {
      const card = commentsTrigger.closest("[data-post-id]");
      const postId = card?.dataset.postId;
      const commentsBox = card?.querySelector(".comments");
      if (!commentsBox) return;
      commentsBox.classList.toggle("open");
      if (
        commentsBox.classList.contains("open") &&
        postId &&
        !commentsBox.dataset.loaded
      ) {
        try {
          const res = await apiFetch(`/posts/${postId}/comments`);
          const list = commentsBox.querySelector(".comments-list");
          if (list) {
            list.innerHTML = (res.comments || [])
              .map((c) => renderCommentItem(c, postId))
              .join("");
          }
          commentsBox.dataset.loaded = "true";
        } catch {
          // Ignore
        }
      }
      return;
    }

    // Add comment
    const sendCommentBtn = e.target.closest("[data-comment-send]");
    if (sendCommentBtn) {
      const card = sendCommentBtn.closest("[data-post-id]");
      const postId = card?.dataset.postId;
      const row = sendCommentBtn.closest(".comment-row");
      const input = row?.querySelector("input");
      const content = input?.value.trim();
      if (!postId || !content) return;

      sendCommentBtn.disabled = true;
      try {
        const res = await apiFetch(`/posts/${postId}/comments`, {
          method: "POST",
          body: JSON.stringify({ content }),
        });
        const list = card.querySelector(".comments-list");
        if (list && res.comment) {
          list.insertAdjacentHTML(
            "beforeend",
            renderCommentItem(res.comment, postId)
          );
        }
        const link = card.querySelector("[data-comments-link]");
        if (link && typeof res.commentsCount === "number") {
          link.textContent = `View all ${res.commentsCount} comments`;
        }
        input.value = "";
      } catch (err) {
        notify(err.message || "Failed to post comment.");
      } finally {
        sendCommentBtn.disabled = false;
      }
      return;
    }

    // Delete comment
    const deleteCommentBtn = e.target.closest("[data-delete-comment]");
    if (deleteCommentBtn) {
      const commentId = deleteCommentBtn.dataset.deleteComment;
      const postId = deleteCommentBtn.dataset.postId;
      try {
        const res = await apiFetch(`/posts/${postId}/comments/${commentId}`, {
          method: "DELETE",
        });
        deleteCommentBtn.closest(".comment-item")?.remove();
        const card = document.querySelector(`[data-post-id="${postId}"]`);
        const link = card?.querySelector("[data-comments-link]");
        if (link && typeof res.commentsCount === "number") {
          link.textContent =
            res.commentsCount > 0
              ? `View all ${res.commentsCount} comments`
              : "Add a comment";
        }
        notify("Comment deleted.");
      } catch (err) {
        notify(err.message || "Failed to delete comment.");
      }
      return;
    }

    // Share post link
    const shareBtn = e.target.closest("[data-share]");
    if (shareBtn) {
      const card = shareBtn.closest("[data-post-id]");
      const slug = card?.dataset.shareSlug || card?.dataset.postId;
      const shareUrl = slug
        ? `${window.location.origin}/post.html?slug=${encodeURIComponent(slug)}`
        : window.location.href;
      if (navigator.share) {
        try {
          await navigator.share({ title: "Aura Post", url: shareUrl });
          return;
        } catch {
          // Fallback to clipboard
        }
      }
      if (navigator.clipboard) {
        try {
          await navigator.clipboard.writeText(shareUrl);
          notify("Shareable post link copied!");
          return;
        } catch {
          // Fallback
        }
      }
      notify(`Share link: ${shareUrl}`);
      return;
    }

    // Follow / Unfollow button
    const followBtn = e.target.closest("[data-follow-user]");
    if (followBtn) {
      const userId = followBtn.dataset.followUser;
      const currentlyFollowing = followBtn.dataset.following === "true";
      followBtn.disabled = true;
      try {
        const res = await apiFetch(`/users/${userId}/follow`, {
          method: currentlyFollowing ? "DELETE" : "POST",
        });
        followBtn.dataset.following = String(res.isFollowing);
        followBtn.textContent = res.isFollowing ? "Following" : "Follow";
        if (typeof options.onFollowToggled === "function") {
          options.onFollowToggled(userId, res);
        }
      } catch (err) {
        notify(err.message || "Failed to update follow status.");
      } finally {
        followBtn.disabled = false;
      }
    }
  });
}

export function openStoryViewerModal(group, opts = {}) {
  let modal = document.getElementById("storyViewerModal");
  if (!modal) {
    document.body.insertAdjacentHTML(
      "beforeend",
      `
      <div class="modal-backdrop" id="storyViewerModal" aria-hidden="true">
        <div class="story-viewer-box" role="dialog" aria-modal="true">
          <div class="story-progress-bars" id="storyProgressBars"></div>
          <header class="story-viewer-head">
            <img class="avatar avatar-sm" id="storyViewerAvatar" src="" alt="">
            <div class="user-meta">
              <strong id="storyViewerUsername"></strong>
              <small id="storyViewerTime"></small>
            </div>
            <button type="button" class="icon-btn" data-close-modal aria-label="Close">×</button>
          </header>
          <div id="storyViewerStage"></div>
          <div class="story-viewer-footer">
            <div style="flex:1;min-width:0">
              <p id="storyViewerCaption" style="font-size:12px"></p>
              <small id="storyViewerStats" class="muted"></small>
            </div>
            <div class="table-actions" id="storyViewerActions"></div>
          </div>
        </div>
      </div>
      `
    );
    modal = document.getElementById("storyViewerModal");
    initModalChrome();
  }

  const stories = group.stories || [];
  if (!stories.length) return;
  let index = opts.startIndex || 0;

  async function renderSlide() {
    const story = stories[index];
    if (!story) {
      closeModal(modal);
      return;
    }

    document.getElementById("storyProgressBars").innerHTML = stories
      .map(
        (_, i) =>
          `<div class="story-progress-bar ${
            i < index ? "done" : i === index ? "active" : ""
          }"></div>`
      )
      .join("");

    document.getElementById("storyViewerAvatar").src = avatarFallbackUrl(
      group.author
    );
    document.getElementById("storyViewerUsername").textContent =
      group.author?.username || "user";
    document.getElementById("storyViewerTime").textContent = formatTimeAgo(
      story.createdAt
    );

    const stage = document.getElementById("storyViewerStage");
    if (story.mediaType === "VIDEO") {
      stage.innerHTML = `<video class="story-viewer-media" src="${escapeHTML(
        story.mediaUrl
      )}" controls autoplay playsinline></video>`;
    } else {
      stage.innerHTML = `<img class="story-viewer-media" src="${escapeHTML(
        story.mediaUrl
      )}" alt="Story">`;
    }

    document.getElementById("storyViewerCaption").textContent =
      story.caption || "";
    const statsEl = document.getElementById("storyViewerStats");
    statsEl.textContent = group.isSelf
      ? `${story.viewsCount || 0} views`
      : "";

    const actions = document.getElementById("storyViewerActions");
    actions.innerHTML = "";

    if (index > 0) {
      const prev = document.createElement("button");
      prev.type = "button";
      prev.className = "mini-btn";
      prev.textContent = "‹ Prev";
      prev.onclick = () => {
        index -= 1;
        renderSlide();
      };
      actions.appendChild(prev);
    }

    if (index < stories.length - 1) {
      const next = document.createElement("button");
      next.type = "button";
      next.className = "mini-btn";
      next.textContent = "Next ›";
      next.onclick = () => {
        index += 1;
        renderSlide();
      };
      actions.appendChild(next);
    }

    if (group.isSelf) {
      const del = document.createElement("button");
      del.type = "button";
      del.className = "mini-btn danger";
      del.textContent = "Delete";
      del.onclick = async () => {
        if (!window.confirm("Delete this story?")) return;
        try {
          await apiFetch(`/stories/${story.id}`, { method: "DELETE" });
          stories.splice(index, 1);
          notify("Story deleted.");
          if (typeof opts.onStoryDeleted === "function") {
            opts.onStoryDeleted(story.id);
          }
          if (!stories.length) {
            closeModal(modal);
          } else {
            index = Math.min(index, stories.length - 1);
            renderSlide();
          }
        } catch (err) {
          notify(err.message || "Failed to delete story.");
        }
      };
      actions.appendChild(del);
    }

    // Record story view on backend
    if (!opts.skipViewRecord) {
      try {
        const res = await apiFetch(`/stories/${story.id}/view`, {
          method: "POST",
        });
        story.hasViewed = true;
        if (group.isSelf && typeof res.viewsCount === "number") {
          statsEl.textContent = `${res.viewsCount} views`;
        }
      } catch {
        // Ignore view logging failure
      }
    }
  }

  openModal("storyViewerModal");
  renderSlide();
}
