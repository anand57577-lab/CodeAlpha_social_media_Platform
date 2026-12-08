"use strict";

import {
  apiFetch,
  clearAuthSession,
  escapeHTML,
  avatarFallbackUrl,
  notify,
  requireAuthenticatedUser,
} from "./api.js";
import { initModalChrome, openModal } from "./ui-components.js";

document.addEventListener("DOMContentLoaded", async () => {
  const user = await requireAuthenticatedUser("admin-login.html");
  if (!user) return;

  if (user.role !== "ADMIN") {
    clearAuthSession();
    window.location.href = "admin-login.html";
    return;
  }

  initModalChrome();

  const mini = document.getElementById("adminProfileMini");
  if (mini) {
    mini.querySelector("img").src = avatarFallbackUrl(user);
    mini.querySelector("strong").textContent = user.fullName;
    mini.querySelector("small").textContent = `@${user.username} · ADMIN`;
  }

  document.getElementById("adminLogoutBtn")?.addEventListener("click", async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } catch {
      // Ignore
    }
    clearAuthSession();
    window.location.href = "admin-login.html";
  });

  let activeTab = "users";
  let state = {
    page: 1,
    q: "",
    status: "",
    verified: "",
    role: "",
    active: "",
    notifType: "",
    isRead: "",
  };

  function setTab(tab) {
    activeTab = tab;
    state.page = 1;
    state.q = "";
    document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.adminTab === tab);
    });
    renderToolbar();
    loadTab();
  }

  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => setTab(btn.dataset.adminTab));
  });

  document.getElementById("refreshAdminBtn")?.addEventListener("click", () => {
    loadStats();
    loadTab();
  });

  async function loadStats() {
    const grid = document.getElementById("adminStatsGrid");
    try {
      const res = await apiFetch("/admin/stats");
      const s = res.stats;
      grid.innerHTML = `
        <div class="stat-card"><small>Total Users</small><strong>${s.totalUsers}</strong><span>${s.activeUsers} active · ${s.recentSignups7d} new (7d)</span></div>
        <div class="stat-card"><small>Verified Users</small><strong>${s.verifiedUsers}</strong><span>${s.unverifiedUsers} unverified</span></div>
        <div class="stat-card"><small>Total Posts</small><strong>${s.totalPosts}</strong><span>${s.totalLikes} likes · ${s.totalComments} comments</span></div>
        <div class="stat-card"><small>Follow Graph</small><strong>${s.totalFollows}</strong><span>Active relationships</span></div>
        <div class="stat-card"><small>Stories</small><strong>${s.activeStories}</strong><span>${s.totalStories} total · ${s.totalHighlights} highlights</span></div>
        <div class="stat-card"><small>Notifications</small><strong>${s.totalNotifications}</strong><span>${s.unreadNotifications} unread</span></div>
      `;
    } catch (err) {
      grid.innerHTML = `<div class="stat-card"><small>Error</small><span>${escapeHTML(
        err.message
      )}</span></div>`;
    }
  }

  function renderToolbar() {
    const toolbar = document.getElementById("adminToolbar");
    let filtersHtml = "";

    if (activeTab === "users") {
      filtersHtml = `
        <select id="filterRole">
          <option value="">All roles</option>
          <option value="USER">Users</option>
          <option value="ADMIN">Admins</option>
        </select>
        <select id="filterStatus">
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="inactive">Deactivated</option>
        </select>
        <select id="filterVerified">
          <option value="">All verification</option>
          <option value="true">Verified</option>
          <option value="false">Unverified</option>
        </select>
      `;
    } else if (activeTab === "stories") {
      filtersHtml = `
        <select id="filterStoryActive">
          <option value="">All stories</option>
          <option value="true">Active (24h)</option>
          <option value="false">Expired</option>
        </select>
      `;
    } else if (activeTab === "notifications") {
      filtersHtml = `
        <select id="filterNotifType">
          <option value="">All types</option>
          <option value="LIKE">Likes</option>
          <option value="COMMENT">Comments</option>
          <option value="FOLLOW">Follows</option>
        </select>
        <select id="filterNotifRead">
          <option value="">All states</option>
          <option value="false">Unread</option>
          <option value="true">Read</option>
        </select>
      `;
    }

    toolbar.innerHTML = `
      ${
        activeTab !== "notifications"
          ? `<label class="searchbox">⌕ <input id="adminSearchInput" placeholder="Search ${activeTab}..." value="${escapeHTML(
              state.q
            )}"></label>`
          : `<div></div>`
      }
      <div class="table-actions">${filtersHtml}</div>
    `;

    let searchTimer;
    document
      .getElementById("adminSearchInput")
      ?.addEventListener("input", (e) => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          state.q = e.target.value.trim();
          state.page = 1;
          loadTab();
        }, 250);
      });

    document.getElementById("filterRole")?.addEventListener("change", (e) => {
      state.role = e.target.value;
      state.page = 1;
      loadTab();
    });
    document.getElementById("filterStatus")?.addEventListener("change", (e) => {
      state.status = e.target.value;
      state.page = 1;
      loadTab();
    });
    document.getElementById("filterVerified")?.addEventListener("change", (e) => {
      state.verified = e.target.value;
      state.page = 1;
      loadTab();
    });
    document
      .getElementById("filterStoryActive")
      ?.addEventListener("change", (e) => {
        state.active = e.target.value;
        state.page = 1;
        loadTab();
      });
    document
      .getElementById("filterNotifType")
      ?.addEventListener("change", (e) => {
        state.notifType = e.target.value;
        state.page = 1;
        loadTab();
      });
    document
      .getElementById("filterNotifRead")
      ?.addEventListener("change", (e) => {
        state.isRead = e.target.value;
        state.page = 1;
        loadTab();
      });
  }

  function renderPagination(pagination) {
    if (!pagination || pagination.totalPages <= 1) return "";
    return `
      <div class="pagination-bar">
        <span>Page ${pagination.page} of ${pagination.totalPages} (${pagination.total} records)</span>
        <div class="table-actions">
          <button type="button" class="mini-btn" id="prevPageBtn" ${
            pagination.page <= 1 ? "disabled" : ""
          }>← Prev</button>
          <button type="button" class="mini-btn" id="nextPageBtn" ${
            pagination.page >= pagination.totalPages ? "disabled" : ""
          }>Next →</button>
        </div>
      </div>
    `;
  }

  function bindPagination(pagination) {
    document.getElementById("prevPageBtn")?.addEventListener("click", () => {
      if (state.page > 1) {
        state.page -= 1;
        loadTab();
      }
    });
    document.getElementById("nextPageBtn")?.addEventListener("click", () => {
      if (state.page < (pagination?.totalPages || 1)) {
        state.page += 1;
        loadTab();
      }
    });
  }

  async function loadTab() {
    const content = document.getElementById("adminContent");
    content.innerHTML = `<div class="empty-state"><p>Loading ${activeTab}...</p></div>`;

    try {
      if (activeTab === "users") await renderUsersTable(content);
      else if (activeTab === "posts") await renderPostsTable(content);
      else if (activeTab === "comments") await renderCommentsTable(content);
      else if (activeTab === "follows") await renderFollowsTable(content);
      else if (activeTab === "stories") await renderStoriesTable(content);
      else if (activeTab === "notifications")
        await renderNotificationsTable(content);
    } catch (err) {
      content.innerHTML = `<div class="empty-state"><p>${escapeHTML(
        err.message
      )}</p></div>`;
    }
  }

  async function renderUsersTable(content) {
    const qs = new URLSearchParams({
      page: String(state.page),
      limit: "10",
      q: state.q,
      role: state.role,
      status: state.status,
      verified: state.verified,
    });
    const res = await apiFetch(`/admin/users?${qs.toString()}`);
    const users = res.users || [];

    content.innerHTML = `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>User</th>
              <th>Email</th>
              <th>Role</th>
              <th>Verification</th>
              <th>Status</th>
              <th>Activity</th>
              <th>Joined</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${users
              .map(
                (u) => `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;gap:9px">
                    <img class="avatar avatar-sm" src="${escapeHTML(
                      avatarFallbackUrl(u)
                    )}" alt="">
                    <div><strong>${escapeHTML(
                      u.fullName
                    )}</strong><br><small class="muted">@${escapeHTML(
                  u.username
                )}</small></div>
                  </div>
                </td>
                <td>${escapeHTML(u.email)}</td>
                <td><span class="badge ${
                  u.role === "ADMIN" ? "badge-purple" : "badge-info"
                }">${escapeHTML(u.role)}</span></td>
                <td><span class="badge ${
                  u.emailVerified ? "badge-ok" : "badge-warn"
                }">${u.emailVerified ? "Verified" : "Unverified"}</span></td>
                <td><span class="badge ${
                  u.isActive ? "badge-ok" : "badge-warn"
                }">${u.isActive ? "Active" : "Deactivated"}</span></td>
                <td>${u._count.posts} posts · ${u._count.followers} followers · ${
                  u._count.following
                } following</td>
                <td>${new Date(u.createdAt).toLocaleDateString()}</td>
                <td>
                  <div class="table-actions">
                    <button type="button" class="mini-btn" data-inspect-user="${escapeHTML(
                      u.id
                    )}">Inspect</button>
                    <button type="button" class="mini-btn" data-toggle-verify="${escapeHTML(
                      u.id
                    )}" data-next-verify="${!u.emailVerified}">${
                  u.emailVerified ? "Unverify" : "Verify"
                }</button>
                    ${
                      u.id !== user.id
                        ? `<button type="button" class="mini-btn ${
                            u.isActive ? "danger" : ""
                          }" data-toggle-status="${escapeHTML(
                            u.id
                          )}" data-next-status="${!u.isActive}">${
                            u.isActive ? "Deactivate" : "Activate"
                          }</button>`
                        : ""
                    }
                  </div>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${renderPagination(res.pagination)}
    `;
    bindPagination(res.pagination);

    content.querySelectorAll("[data-inspect-user]").forEach((btn) => {
      btn.addEventListener("click", () => inspectUser(btn.dataset.inspectUser));
    });

    content.querySelectorAll("[data-toggle-status]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextStatus = btn.dataset.nextStatus === "true";
        await apiFetch(`/admin/users/${btn.dataset.toggleStatus}/status`, {
          method: "PATCH",
          body: JSON.stringify({ isActive: nextStatus }),
        });
        notify(nextStatus ? "Account activated." : "Account deactivated.");
        loadStats();
        loadTab();
      });
    });

    content.querySelectorAll("[data-toggle-verify]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const nextVerify = btn.dataset.nextVerify === "true";
        await apiFetch(`/admin/users/${btn.dataset.toggleVerify}/verify`, {
          method: "PATCH",
          body: JSON.stringify({ emailVerified: nextVerify }),
        });
        notify(nextVerify ? "User verified." : "User unverified.");
        loadStats();
        loadTab();
      });
    });
  }

  async function inspectUser(userId) {
    const title = document.getElementById("adminDetailTitle");
    const body = document.getElementById("adminDetailBody");
    title.textContent = "User Details";
    body.innerHTML = `<p class="muted">Loading user details...</p>`;
    openModal("adminDetailModal");

    try {
      const res = await apiFetch(`/admin/users/${userId}`);
      const u = res.user;
      body.innerHTML = `
        <div style="display:flex;gap:14px;align-items:center">
          <img class="avatar" src="${escapeHTML(avatarFallbackUrl(u))}" alt="">
          <div>
            <h3>${escapeHTML(u.fullName)} (@${escapeHTML(u.username)})</h3>
            <p class="muted">${escapeHTML(u.email)} · Joined ${new Date(
        u.createdAt
      ).toLocaleString()}</p>
            <p style="font-size:12px;margin-top:4px">${escapeHTML(
              u.bio || "No bio"
            )}</p>
            <p class="tiny-note">${escapeHTML(
              u.profile?.headline || ""
            )} ${escapeHTML(u.profile?.website || "")} ${escapeHTML(
        u.profile?.location || ""
      )}</p>
          </div>
        </div>
        <div class="profile-stats">
          <span><strong>${u._count.posts}</strong> posts</span>
          <span><strong>${u._count.followers}</strong> followers</span>
          <span><strong>${u._count.following}</strong> following</span>
          <span><strong>${u._count.likes}</strong> likes given</span>
          <span><strong>${u._count.comments}</strong> comments</span>
          <span><strong>${u._count.stories}</strong> stories</span>
          <span><strong>${u._count.highlights}</strong> highlights</span>
        </div>
        <div>
          <strong style="font-size:12px">Recent Posts (${u.posts.length})</strong>
          <div class="page-grid" style="margin-top:8px">
            ${u.posts
              .map(
                (p) =>
                  `<div class="tile"><img src="${escapeHTML(
                    p.media[0]?.url || ""
                  )}" alt=""><span class="tile-overlay">♥ ${
                    p._count.likes
                  } · 💬 ${p._count.comments}</span></div>`
              )
              .join("")}
          </div>
        </div>
      `;
    } catch (err) {
      body.innerHTML = `<p class="muted">${escapeHTML(err.message)}</p>`;
    }
  }

  async function renderPostsTable(content) {
    const qs = new URLSearchParams({
      page: String(state.page),
      limit: "10",
      q: state.q,
    });
    const res = await apiFetch(`/admin/posts?${qs.toString()}`);
    const posts = res.posts || [];

    content.innerHTML = `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Media</th>
              <th>Author</th>
              <th>Caption</th>
              <th>Engagement</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${posts
              .map(
                (p) => `
              <tr>
                <td><img src="${escapeHTML(
                  p.media[0]?.url || ""
                )}" alt="" style="width:48px;height:48px;border-radius:10px;object-fit:cover"></td>
                <td><strong>@${escapeHTML(p.author.username)}</strong><br><small class="muted">${escapeHTML(
                  p.author.fullName
                )}</small></td>
                <td style="max-width:260px">${escapeHTML(
                  (p.caption || "—").slice(0, 90)
                )}</td>
                <td>${p._count.likes} likes · ${p._count.comments} comments · ${
                  p._count.savedBy
                } saves</td>
                <td>${new Date(p.createdAt).toLocaleDateString()}</td>
                <td>
                  <div class="table-actions">
                    <button type="button" class="mini-btn" data-inspect-post="${escapeHTML(
                      p.id
                    )}">Engagement</button>
                    <button type="button" class="mini-btn danger" data-admin-delete-post="${escapeHTML(
                      p.id
                    )}">Delete</button>
                  </div>
                </td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${renderPagination(res.pagination)}
    `;
    bindPagination(res.pagination);

    content.querySelectorAll("[data-inspect-post]").forEach((btn) => {
      btn.addEventListener("click", () => inspectPost(btn.dataset.inspectPost));
    });

    content.querySelectorAll("[data-admin-delete-post]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("Delete this post and clean up its Cloudinary media?"))
          return;
        await apiFetch(`/admin/posts/${btn.dataset.adminDeletePost}`, {
          method: "DELETE",
        });
        notify("Post and media removed.");
        loadStats();
        loadTab();
      });
    });
  }

  async function inspectPost(postId) {
    const title = document.getElementById("adminDetailTitle");
    const body = document.getElementById("adminDetailBody");
    title.textContent = "Post Engagement Details";
    body.innerHTML = `<p class="muted">Loading...</p>`;
    openModal("adminDetailModal");

    try {
      const res = await apiFetch(`/admin/posts/${postId}`);
      const p = res.post;
      body.innerHTML = `
        <p><strong>@${escapeHTML(p.author.username)}</strong>: ${escapeHTML(
        p.caption || "(No caption)"
      )}</p>
        <div style="display:flex;gap:8px;overflow:auto">
          ${p.media
            .map((m) =>
              m.mediaType === "VIDEO"
                ? `<video src="${escapeHTML(
                    m.url
                  )}" controls style="max-height:180px;border-radius:10px"></video>`
                : `<img src="${escapeHTML(
                    m.url
                  )}" alt="" style="max-height:180px;border-radius:10px">`
            )
            .join("")}
        </div>
        <div>
          <strong style="font-size:12px">Liked by (${p.likes.length})</strong>
          <p class="muted" style="margin-top:4px">${
            p.likes.length
              ? p.likes
                  .map((l) => `@${escapeHTML(l.user.username)}`)
                  .join(", ")
              : "No likes yet"
          }</p>
        </div>
        <div>
          <strong style="font-size:12px">Comments (${p.comments.length})</strong>
          <div style="margin-top:6px;max-height:180px;overflow:auto">
            ${
              p.comments.length
                ? p.comments
                    .map(
                      (c) =>
                        `<p style="font-size:12px;margin-bottom:6px"><strong>@${escapeHTML(
                          c.author.username
                        )}</strong>: ${escapeHTML(c.content)}</p>`
                    )
                    .join("")
                : `<p class="muted">No comments yet</p>`
            }
          </div>
        </div>
      `;
    } catch (err) {
      body.innerHTML = `<p class="muted">${escapeHTML(err.message)}</p>`;
    }
  }

  async function renderCommentsTable(content) {
    const qs = new URLSearchParams({
      page: String(state.page),
      limit: "15",
      q: state.q,
    });
    const res = await apiFetch(`/admin/comments?${qs.toString()}`);
    const comments = res.comments || [];

    content.innerHTML = `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr><th>Author</th><th>Comment</th><th>Post</th><th>Date</th><th>Action</th></tr>
          </thead>
          <tbody>
            ${comments
              .map(
                (c) => `
              <tr>
                <td>@${escapeHTML(c.author.username)}</td>
                <td>${escapeHTML(c.content)}</td>
                <td><a href="post.html?id=${encodeURIComponent(
                  c.post.id
                )}" style="color:var(--cyan)">${escapeHTML(
                  (c.post.caption || "View post").slice(0, 40)
                )}</a></td>
                <td>${new Date(c.createdAt).toLocaleDateString()}</td>
                <td><button type="button" class="mini-btn danger" data-del-comment="${escapeHTML(
                  c.id
                )}">Delete</button></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${renderPagination(res.pagination)}
    `;
    bindPagination(res.pagination);

    content.querySelectorAll("[data-del-comment]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("Remove this comment?")) return;
        await apiFetch(`/admin/comments/${btn.dataset.delComment}`, {
          method: "DELETE",
        });
        notify("Comment removed.");
        loadStats();
        loadTab();
      });
    });
  }

  async function renderFollowsTable(content) {
    const qs = new URLSearchParams({
      page: String(state.page),
      limit: "20",
      q: state.q,
    });
    const res = await apiFetch(`/admin/follows?${qs.toString()}`);
    const follows = res.follows || [];

    content.innerHTML = `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr><th>Follower</th><th></th><th>Following</th><th>Since</th></tr>
          </thead>
          <tbody>
            ${follows
              .map(
                (f) => `
              <tr>
                <td><strong>@${escapeHTML(f.follower.username)}</strong> (${escapeHTML(
                  f.follower.fullName
                )})</td>
                <td style="color:var(--cyan)">→</td>
                <td><strong>@${escapeHTML(f.following.username)}</strong> (${escapeHTML(
                  f.following.fullName
                )})</td>
                <td>${new Date(f.createdAt).toLocaleString()}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${renderPagination(res.pagination)}
    `;
    bindPagination(res.pagination);
  }

  async function renderStoriesTable(content) {
    const qs = new URLSearchParams({
      page: String(state.page),
      limit: "12",
      q: state.q,
      active: state.active,
    });
    const res = await apiFetch(`/admin/stories?${qs.toString()}`);
    const stories = res.stories || [];
    const highlights = res.highlights || [];

    content.innerHTML = `
      <h3 style="margin-bottom:10px">Stories</h3>
      <div class="admin-table-wrap" style="margin-bottom:24px">
        <table class="admin-table">
          <thead>
            <tr><th>Media</th><th>Author</th><th>Caption</th><th>Status</th><th>Views</th><th>Expires</th><th>Action</th></tr>
          </thead>
          <tbody>
            ${stories
              .map(
                (s) => `
              <tr>
                <td><img src="${escapeHTML(
                  s.mediaUrl
                )}" alt="" style="width:42px;height:42px;border-radius:8px;object-fit:cover"></td>
                <td>@${escapeHTML(s.author.username)}</td>
                <td>${escapeHTML(s.caption || "—")}</td>
                <td><span class="badge ${
                  s.isActive ? "badge-ok" : "badge-warn"
                }">${s.isActive ? "Active" : "Expired"}</span></td>
                <td>${s._count.views}</td>
                <td>${new Date(s.expiresAt).toLocaleString()}</td>
                <td><button type="button" class="mini-btn danger" data-del-story="${escapeHTML(
                  s.id
                )}">Delete</button></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${renderPagination(res.pagination)}

      <h3 style="margin:22px 0 10px">Profile Highlights (${highlights.length})</h3>
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr><th>Title</th><th>Owner</th><th>Stories Count</th><th>Created</th><th>Action</th></tr>
          </thead>
          <tbody>
            ${highlights
              .map(
                (h) => `
              <tr>
                <td>${escapeHTML(h.title)}</td>
                <td>@${escapeHTML(h.user.username)}</td>
                <td>${h._count.stories}</td>
                <td>${new Date(h.createdAt).toLocaleDateString()}</td>
                <td><button type="button" class="mini-btn danger" data-del-highlight="${escapeHTML(
                  h.id
                )}">Delete</button></td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    `;
    bindPagination(res.pagination);

    content.querySelectorAll("[data-del-story]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("Delete this story and its media?")) return;
        await apiFetch(`/admin/stories/${btn.dataset.delStory}`, {
          method: "DELETE",
        });
        notify("Story deleted.");
        loadStats();
        loadTab();
      });
    });

    content.querySelectorAll("[data-del-highlight]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        if (!window.confirm("Delete this highlight?")) return;
        await apiFetch(`/admin/highlights/${btn.dataset.delHighlight}`, {
          method: "DELETE",
        });
        notify("Highlight deleted.");
        loadStats();
        loadTab();
      });
    });
  }

  async function renderNotificationsTable(content) {
    const qs = new URLSearchParams({
      page: String(state.page),
      limit: "20",
      type: state.notifType,
      isRead: state.isRead,
    });
    const res = await apiFetch(`/admin/notifications?${qs.toString()}`);
    const notifications = res.notifications || [];

    content.innerHTML = `
      <div class="admin-table-wrap">
        <table class="admin-table">
          <thead>
            <tr><th>Type</th><th>Actor</th><th>Recipient</th><th>Message</th><th>State</th><th>Date</th></tr>
          </thead>
          <tbody>
            ${notifications
              .map(
                (n) => `
              <tr>
                <td><span class="badge badge-purple">${escapeHTML(n.type)}</span></td>
                <td>@${escapeHTML(n.actor.username)}</td>
                <td>@${escapeHTML(n.recipient.username)}</td>
                <td>${escapeHTML(n.message || "—")}</td>
                <td><span class="badge ${
                  n.isRead ? "badge-ok" : "badge-info"
                }">${n.isRead ? "Read" : "Unread"}</span></td>
                <td>${new Date(n.createdAt).toLocaleString()}</td>
              </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
      ${renderPagination(res.pagination)}
    `;
    bindPagination(res.pagination);
  }

  loadStats();
  renderToolbar();
  loadTab();
});
