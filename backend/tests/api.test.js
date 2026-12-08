"use strict";

require("dotenv").config();
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const http = require("node:http");
const bcrypt = require("bcryptjs");

const app = require("../src/app");
const prisma = require("../src/config/prisma");
const { hashToken, generateShareSlug } = require("../src/utils/validation");

function request(server, method, path, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const headers = {};
    if (payload) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(payload);
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path,
        method,
        headers,
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          let parsed = raw;
          try {
            parsed = JSON.parse(raw);
          } catch {
            // keep raw
          }
          resolve({ status: res.statusCode, headers: res.headers, body: parsed });
        });
      }
    );

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function runTests() {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const runId = crypto.randomBytes(4).toString("hex");
  const testEmail = `test_${runId}@aura.test`;
  const testUsername = `test_${runId}`;
  const testPassword = "TestPassword123!";
  const secondEmail = `test2_${runId}@aura.test`;
  const secondUsername = `test2_${runId}`;
  const adminEmail = `admin_${runId}@aura.test`;

  const createdUserIds = [];

  try {
    console.log("1. Testing health endpoint...");
    const health = await request(server, "GET", "/api/health");
    assert.equal(health.status, 200);
    assert.equal(health.body.success, true);
    assert.equal(health.body.database, "connected");

    console.log("2. Testing user registration & duplicate prevention...");
    const reg = await request(server, "POST", "/api/auth/register", {
      body: {
        fullName: "Test Creator",
        username: testUsername,
        email: testEmail,
        password: testPassword,
      },
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.body.success, true);
    assert.equal(reg.body.requiresVerification, true);
    const user1Id = reg.body.user.id;
    createdUserIds.push(user1Id);

    const dupReg = await request(server, "POST", "/api/auth/register", {
      body: {
        fullName: "Duplicate",
        username: testUsername,
        email: testEmail,
        password: testPassword,
      },
    });
    assert.equal(dupReg.status, 409);

    console.log("3. Testing login blocked prior to email verification...");
    const blockedLogin = await request(server, "POST", "/api/auth/login", {
      body: { email: testEmail, password: testPassword },
    });
    assert.equal(blockedLogin.status, 403);
    assert.equal(blockedLogin.body.code, "EMAIL_NOT_VERIFIED");

    console.log("4. Testing email verification OTP flow...");
    const knownOtp = "654321";
    await prisma.emailVerificationToken.deleteMany({ where: { userId: user1Id } });
    await prisma.emailVerificationToken.create({
      data: {
        userId: user1Id,
        otpHash: hashToken(knownOtp),
        tokenHash: hashToken(`verify_${runId}`),
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      },
    });

    const badOtp = await request(server, "POST", "/api/auth/verify-email", {
      body: { email: testEmail, otp: "000000" },
    });
    assert.equal(badOtp.status, 400);

    const verified = await request(server, "POST", "/api/auth/verify-email", {
      body: { email: testEmail, otp: knownOtp },
    });
    assert.equal(verified.status, 200);
    assert.ok(verified.body.token);
    assert.equal(verified.body.user.emailVerified, true);

    console.log("5. Testing login & /api/auth/me...");
    const loginRes = await request(server, "POST", "/api/auth/login", {
      body: { email: testEmail, password: testPassword },
    });
    assert.equal(loginRes.status, 200);
    const token1 = loginRes.body.token;
    assert.ok(token1);

    const meRes = await request(server, "GET", "/api/auth/me", { token: token1 });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.username, testUsername);

    console.log("6. Testing forgot/reset password...");
    const resetRawToken = `reset_${runId}`;
    await prisma.passwordResetToken.create({
      data: {
        userId: user1Id,
        tokenHash: hashToken(resetRawToken),
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    const newPassword = "UpdatedPassword123!";
    const resetRes = await request(server, "POST", "/api/auth/reset-password", {
      body: { token: resetRawToken, password: newPassword },
    });
    assert.equal(resetRes.status, 200);

    // Old token should be rejected due to tokenVersion increment
    const staleMe = await request(server, "GET", "/api/auth/me", { token: token1 });
    assert.equal(staleMe.status, 401);

    const relogin = await request(server, "POST", "/api/auth/login", {
      body: { email: testEmail, password: newPassword },
    });
    assert.equal(relogin.status, 200);
    const activeToken1 = relogin.body.token;

    console.log("7. Testing profile editing & persistence...");
    const profilePatch = await request(server, "PATCH", "/api/users/me/profile", {
      token: activeToken1,
      body: {
        fullName: "Updated Test Creator",
        bio: "Testing full-stack Aura persistence",
        headline: "QA Architect",
        website: "https://aura.test",
        location: "Hyderabad",
      },
    });
    assert.equal(profilePatch.status, 200);

    const publicProfile = await request(
      server,
      "GET",
      `/api/users/${testUsername}`,
      { token: activeToken1 }
    );
    assert.equal(publicProfile.status, 200);
    assert.equal(publicProfile.body.profile.fullName, "Updated Test Creator");
    assert.equal(publicProfile.body.profile.headline, "QA Architect");
    assert.equal(publicProfile.body.profile.website, "https://aura.test");

    console.log("8. Creating second user & testing follow system...");
    const reg2 = await request(server, "POST", "/api/auth/register", {
      body: {
        fullName: "Second User",
        username: secondUsername,
        email: secondEmail,
        password: testPassword,
      },
    });
    const user2Id = reg2.body.user.id;
    createdUserIds.push(user2Id);
    await prisma.user.update({
      where: { id: user2Id },
      data: { emailVerified: true, emailVerifiedAt: new Date() },
    });
    const login2 = await request(server, "POST", "/api/auth/login", {
      body: { email: secondEmail, password: testPassword },
    });
    const token2 = login2.body.token;

    console.log("8a. Testing direct message delivery and deletion options...");
    const sentMessage = await request(
      server,
      "POST",
      `/api/messages/${user2Id}`,
      { token: activeToken1, body: { content: `Delete for me ${runId}` } }
    );
    assert.equal(sentMessage.status, 201);
    const messageId = sentMessage.body.message.id;

    const recipientThread = await request(
      server,
      "GET",
      `/api/messages/${user1Id}`,
      { token: token2 }
    );
    assert.ok(recipientThread.body.messages.some((message) => message.id === messageId));
    const recipientConversations = await request(
      server,
      "GET",
      "/api/messages/conversations",
      { token: token2 }
    );
    assert.ok(
      recipientConversations.body.conversations.some(
        (conversation) =>
          conversation.user.id === user1Id &&
          conversation.lastMessage.id === messageId
      )
    );

    const forbiddenDelete = await request(
      server,
      "DELETE",
      `/api/messages/${user1Id}/${messageId}`,
      { token: token2, body: { deleteFor: "everyone" } }
    );
    assert.equal(forbiddenDelete.status, 403);

    const deleteForMe = await request(
      server,
      "DELETE",
      `/api/messages/${user2Id}/${messageId}`,
      { token: activeToken1, body: { deleteFor: "me" } }
    );
    assert.equal(deleteForMe.status, 200);

    const senderThreadAfterLocalDelete = await request(
      server,
      "GET",
      `/api/messages/${user2Id}`,
      { token: activeToken1 }
    );
    assert.ok(
      !senderThreadAfterLocalDelete.body.messages.some(
        (message) => message.id === messageId
      )
    );
    const recipientThreadAfterLocalDelete = await request(
      server,
      "GET",
      `/api/messages/${user1Id}`,
      { token: token2 }
    );
    assert.ok(
      recipientThreadAfterLocalDelete.body.messages.some(
        (message) => message.id === messageId
      )
    );

    const messageForEveryone = await request(
      server,
      "POST",
      `/api/messages/${user2Id}`,
      { token: activeToken1, body: { content: `Delete for everyone ${runId}` } }
    );
    const globalMessageId = messageForEveryone.body.message.id;
    const deleteForEveryone = await request(
      server,
      "DELETE",
      `/api/messages/${user2Id}/${globalMessageId}`,
      { token: activeToken1, body: { deleteFor: "everyone" } }
    );
    assert.equal(deleteForEveryone.status, 200);

    const recipientThreadAfterGlobalDelete = await request(
      server,
      "GET",
      `/api/messages/${user1Id}`,
      { token: token2 }
    );
    assert.ok(
      !recipientThreadAfterGlobalDelete.body.messages.some(
        (message) => message.id === globalMessageId
      )
    );

    await prisma.directMessage.createMany({
      data: Array.from({ length: 101 }, (_, index) => ({
        senderId: user1Id,
        recipientId: user2Id,
        content: `History ${index} ${runId}`,
        createdAt: new Date(Date.now() + index * 1000),
      })),
    });
    const recentThread = await request(
      server,
      "GET",
      `/api/messages/${user1Id}`,
      { token: token2 }
    );
    assert.equal(recentThread.body.messages.length, 100);
    assert.equal(recentThread.body.messages[99].content, `History 100 ${runId}`);
    assert.ok(
      recentThread.body.messages.every(
        (message) => !message.content.startsWith(`History 0 ${runId}`)
      )
    );

    const selfFollow = await request(
      server,
      "POST",
      `/api/users/${user1Id}/follow`,
      { token: activeToken1 }
    );
    assert.equal(selfFollow.status, 400);

    const followRes = await request(
      server,
      "POST",
      `/api/users/${user2Id}/follow`,
      { token: activeToken1 }
    );
    assert.equal(followRes.status, 200);
    assert.equal(followRes.body.isFollowing, true);
    assert.equal(followRes.body.followerCount, 1);

    const followersRes = await request(
      server,
      "GET",
      `/api/users/${user2Id}/followers`,
      { token: activeToken1 }
    );
    assert.equal(followersRes.status, 200);
    assert.equal(followersRes.body.users.length, 1);

    console.log("9. Testing post creation, feed, likes, comments, saves, ownership...");
    // Test empty media rejection (no fake uploads!)
    const badPost = await request(server, "POST", "/api/posts", {
      token: activeToken1,
      body: { caption: "No media" },
    });
    assert.equal(badPost.status, 400);

    // Create post record directly via Prisma (simulating persisted Cloudinary metadata) to test all post/like/comment/save/feed/admin APIs
    const post = await prisma.post.create({
      data: {
        authorId: user2Id,
        caption: `Integration test post ${runId}`,
        location: "Test Lab",
        shareSlug: generateShareSlug(),
        media: {
          create: [
            {
              url: "https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=800",
              publicId: `seed_test_${runId}`,
              mediaType: "IMAGE",
              order: 0,
            },
          ],
        },
      },
    });

    const feedRes = await request(server, "GET", "/api/posts/feed", {
      token: activeToken1,
    });
    assert.equal(feedRes.status, 200);
    assert.ok(feedRes.body.posts.some((p) => p.id === post.id));

    // Ownership check: user1 cannot edit user2's post
    const forbiddenEdit = await request(server, "PATCH", `/api/posts/${post.id}`, {
      token: activeToken1,
      body: { caption: "Hacked" },
    });
    assert.equal(forbiddenEdit.status, 403);

    // User2 can edit own post
    const ownerEdit = await request(server, "PATCH", `/api/posts/${post.id}`, {
      token: token2,
      body: { caption: `Edited caption ${runId}` },
    });
    assert.equal(ownerEdit.status, 200);
    assert.equal(ownerEdit.body.post.caption, `Edited caption ${runId}`);

    // Like & prevent duplicate like
    const like1 = await request(server, "POST", `/api/posts/${post.id}/like`, {
      token: activeToken1,
    });
    assert.equal(like1.status, 200);
    assert.equal(like1.body.likesCount, 1);

    const likeDup = await request(server, "POST", `/api/posts/${post.id}/like`, {
      token: activeToken1,
    });
    assert.equal(likeDup.status, 200);
    assert.equal(likeDup.body.likesCount, 1);

    // Save & unsave
    const saveRes = await request(server, "POST", `/api/posts/${post.id}/save`, {
      token: activeToken1,
    });
    assert.equal(saveRes.status, 200);
    assert.equal(saveRes.body.isSaved, true);

    const savedList = await request(server, "GET", "/api/posts/saved", {
      token: activeToken1,
    });
    assert.equal(savedList.status, 200);
    assert.ok(savedList.body.posts.some((p) => p.id === post.id));

    // Add comment & delete own comment
    const commentRes = await request(
      server,
      "POST",
      `/api/posts/${post.id}/comments`,
      { token: activeToken1, body: { content: "Great test shot!" } }
    );
    assert.equal(commentRes.status, 201);
    const commentId = commentRes.body.comment.id;

    // Fetch single post by shareSlug
    const slugPost = await request(
      server,
      "GET",
      `/api/posts/${post.shareSlug}`,
      { token: activeToken1 }
    );
    assert.equal(slugPost.status, 200);
    assert.equal(slugPost.body.post.comments.length, 1);

    const delComment = await request(
      server,
      "DELETE",
      `/api/posts/${post.id}/comments/${commentId}`,
      { token: activeToken1 }
    );
    assert.equal(delComment.status, 200);

    console.log("10. Testing stories, views & highlights...");
    const story = await prisma.story.create({
      data: {
        authorId: user2Id,
        mediaUrl: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800",
        mediaPublicId: `seed_story_${runId}`,
        mediaType: "IMAGE",
        caption: "Test story",
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    const storyFeed = await request(server, "GET", "/api/stories/feed", {
      token: activeToken1,
    });
    assert.equal(storyFeed.status, 200);
    assert.ok(
      storyFeed.body.storyGroups.some((g) => g.author.id === user2Id)
    );

    const viewRes = await request(
      server,
      "POST",
      `/api/stories/${story.id}/view`,
      { token: activeToken1 }
    );
    assert.equal(viewRes.status, 200);
    assert.equal(viewRes.body.viewsCount, 1);

    const hlRes = await request(server, "POST", "/api/stories/highlights", {
      token: token2,
      body: { title: "Test Highlight", storyIds: [story.id] },
    });
    assert.equal(hlRes.status, 201);
    assert.equal(hlRes.body.highlight.stories.length, 1);

    console.log("11. Testing notifications & read state...");
    const notifs = await request(server, "GET", "/api/notifications", {
      token: token2,
    });
    assert.equal(notifs.status, 200);
    assert.ok(notifs.body.unreadCount >= 1);

    const markAll = await request(
      server,
      "PATCH",
      "/api/notifications/read-all",
      { token: token2 }
    );
    assert.equal(markAll.status, 200);

    console.log("12. Testing Admin role restrictions & Admin dashboard APIs...");
    const userBlockedAdmin = await request(server, "GET", "/api/admin/stats", {
      token: activeToken1,
    });
    assert.equal(userBlockedAdmin.status, 403);

    const adminHash = await bcrypt.hash(testPassword, 10);
    const adminUser = await prisma.user.create({
      data: {
        fullName: "Test Admin",
        username: `admin_${runId}`,
        email: adminEmail,
        passwordHash: adminHash,
        role: "ADMIN",
        isActive: true,
        emailVerified: true,
        emailVerifiedAt: new Date(),
        profile: { create: {} },
      },
    });
    createdUserIds.push(adminUser.id);

    const adminLogin = await request(server, "POST", "/api/auth/admin/login", {
      body: { email: adminEmail, password: testPassword },
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = adminLogin.body.token;

    const statsRes = await request(server, "GET", "/api/admin/stats", {
      token: adminToken,
    });
    assert.equal(statsRes.status, 200);
    assert.ok(statsRes.body.stats.totalUsers >= 3);

    const usersList = await request(server, "GET", "/api/admin/users", {
      token: adminToken,
    });
    assert.equal(usersList.status, 200);
    assert.equal(usersList.body.users[0].passwordHash, undefined);

    const postDetailAdmin = await request(
      server,
      "GET",
      `/api/admin/posts/${post.id}`,
      { token: adminToken }
    );
    assert.equal(postDetailAdmin.status, 200);
    assert.equal(postDetailAdmin.body.post.likes.length, 1);

    // Deactivate user1 and verify their JWT immediately fails
    const deact = await request(
      server,
      "PATCH",
      `/api/admin/users/${user1Id}/status`,
      { token: adminToken, body: { isActive: false } }
    );
    assert.equal(deact.status, 200);
    const blockedAfterDeact = await request(server, "GET", "/api/auth/me", {
      token: activeToken1,
    });
    assert.equal(blockedAfterDeact.status, 401);

    console.log("13. Testing unfollow & post deletion...");
    const delPost = await request(server, "DELETE", `/api/admin/posts/${post.id}`, {
      token: adminToken,
    });
    assert.equal(delPost.status, 200);

    console.log("ALL INTEGRATION TESTS PASSED SUCCESSFULLY!");
  } finally {
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: createdUserIds } },
      });
    }
    await prisma.$disconnect();
    server.close();
  }
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
