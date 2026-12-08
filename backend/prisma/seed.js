"use strict";

require("dotenv").config();
const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");
const { isPlaceholder } = require("../src/config/env");

const prisma = new PrismaClient();

const DEMO_USERS = [
  {
    fullName: "Maya Rose",
    username: "maya_rose",
    email: "maya.rose@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=300&h=300&fit=crop&crop=faces",
    bio: "Collecting golden hours, quiet cafés, and starry coastlines.",
    headline: "Visual Storyteller & Creator",
    website: "https://aura.demo/maya",
    location: "San Francisco, CA",
    coverUrl:
      "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "James Vance",
    username: "james_creates",
    email: "james.creates@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=300&h=300&fit=crop&crop=faces",
    bio: "Designing calm spaces and minimalist architectural studies.",
    headline: "Product Designer & Architect",
    website: "https://aura.demo/james",
    location: "New York, NY",
    coverUrl:
      "https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Nina Patel",
    username: "nina_jpg",
    email: "nina.patel@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=300&h=300&fit=crop&crop=faces",
    bio: "Chasing mountain mist, analog film frames, and slow mornings.",
    headline: "Film Photographer",
    website: "https://aura.demo/nina",
    location: "Seattle, WA",
    coverUrl:
      "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Leo Rivera",
    username: "leo_frames",
    email: "leo.rivera@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=300&h=300&fit=crop&crop=faces",
    bio: "Midnight streets, neon reflections, and synth playlists.",
    headline: "Cinematographer",
    website: "https://aura.demo/leo",
    location: "Tokyo, JP",
    coverUrl:
      "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Sana Mori",
    username: "sana_art",
    email: "sana.mori@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1531123897727-8f129e1688ce?w=300&h=300&fit=crop&crop=faces",
    bio: "Digital painter exploring lavender light and dreamy atmospheres.",
    headline: "Digital Artist & Illustrator",
    website: "https://aura.demo/sana",
    location: "Kyoto, JP",
    coverUrl:
      "https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Aria Chen",
    username: "aria_zen",
    email: "aria.chen@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1517841905240-472988babdf9?w=300&h=300&fit=crop&crop=faces",
    bio: "Botanicals, ceramics, and mindful daily rituals.",
    headline: "Ceramicist & Curator",
    website: "https://aura.demo/aria",
    location: "Portland, OR",
    coverUrl:
      "https://images.unsplash.com/photo-1490730141103-6cac27aaab94?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Kiran Verma",
    username: "kiran_dev",
    email: "kiran.verma@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=300&h=300&fit=crop&crop=faces",
    bio: "Building creative web tools & stargazing on weekends.",
    headline: "Creative Technologist",
    website: "https://aura.demo/kiran",
    location: "Bengaluru, IN",
    coverUrl:
      "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Claire Moreau",
    username: "claire_sky",
    email: "claire.moreau@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=300&h=300&fit=crop&crop=faces",
    bio: "Pastry notes, rainy Paris walks, and handwritten letters.",
    headline: "Editorial Writer",
    website: "https://aura.demo/claire",
    location: "Paris, FR",
    coverUrl:
      "https://images.unsplash.com/photo-1500534623283-312aade485b7?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Omar Haddad",
    username: "omar_lens",
    email: "omar.haddad@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=300&h=300&fit=crop&crop=faces",
    bio: "Desert horizons and architectural shadows.",
    headline: "Landscape Photographer",
    website: "https://aura.demo/omar",
    location: "Amman, JO",
    coverUrl:
      "https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Zoe Brooks",
    username: "zoe_studio",
    email: "zoe.brooks@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1488426862026-3ee34a7d66df?w=300&h=300&fit=crop&crop=faces",
    bio: "Soundscapes, vinyl records, and late-night studio sessions.",
    headline: "Sound Designer",
    website: "https://aura.demo/zoe",
    location: "Austin, TX",
    coverUrl:
      "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Lucas Meyer",
    username: "lucas_vibe",
    email: "lucas.meyer@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=300&h=300&fit=crop&crop=faces",
    bio: "Cycling alpine passes and brewing espresso at dawn.",
    headline: "Adventure Documentary",
    website: "https://aura.demo/lucas",
    location: "Zurich, CH",
    coverUrl:
      "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1200&auto=format&fit=crop",
  },
  {
    fullName: "Tara Bloom",
    username: "tara_bloom",
    email: "tara.bloom@aura.demo",
    avatarUrl:
      "https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=300&h=300&fit=crop&crop=faces",
    bio: "Floral installations, soft light, and seasonal tables.",
    headline: "Floral Artist",
    website: "https://aura.demo/tara",
    location: "Melbourne, AU",
    coverUrl:
      "https://images.unsplash.com/photo-1490750967868-88aa4486c946?w=1200&auto=format&fit=crop",
  },
];

const DEMO_POSTS = [
  {
    slug: "seed-golden-hour-coast",
    username: "maya_rose",
    caption: "Golden hour has my whole heart. ✨ Somewhere between the stars and the sea.",
    location: "Big Sur, California",
    media: [
      {
        url: "https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?w=1080&auto=format&fit=crop",
        publicId: "seed_post_golden_hour_1",
      },
      {
        url: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1080&auto=format&fit=crop",
        publicId: "seed_post_golden_hour_2",
      },
    ],
  },
  {
    slug: "seed-corner-of-calm",
    username: "james_creates",
    caption: "A little corner of calm to make things happen. Morning studio light hit just right.",
    location: "SoHo, New York",
    media: [
      {
        url: "https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1080&auto=format&fit=crop",
        publicId: "seed_post_studio_1",
      },
    ],
  },
  {
    slug: "seed-open-roads",
    username: "nina_jpg",
    caption: "Collecting places that make me feel small in the best way. Shot on 35mm.",
    location: "North Cascades, WA",
    media: [
      {
        url: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?w=1080&auto=format&fit=crop",
        publicId: "seed_post_road_1",
      },
    ],
  },
  {
    slug: "seed-midnight-peaks",
    username: "leo_frames",
    caption: "Midnight silence under a million quiet stars.",
    location: "Mount Fuji, Japan",
    media: [
      {
        url: "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=1080&auto=format&fit=crop",
        publicId: "seed_post_stars_1",
      },
    ],
  },
  {
    slug: "seed-ocean-currents",
    username: "sana_art",
    caption: "Studying cyan waves and violet reflections for a new series.",
    location: "Kyoto Studio",
    media: [
      {
        url: "https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=1080&auto=format&fit=crop",
        publicId: "seed_post_ocean_1",
      },
    ],
  },
  {
    slug: "seed-warm-horizon",
    username: "aria_zen",
    caption: "Slow evening breathing after a full day at the kiln.",
    location: "Portland, Oregon",
    media: [
      {
        url: "https://images.unsplash.com/photo-1490730141103-6cac27aaab94?w=1080&auto=format&fit=crop",
        publicId: "seed_post_horizon_1",
      },
    ],
  },
  {
    slug: "seed-alpine-lake",
    username: "kiran_dev",
    caption: "Disconnected for 48 hours. Nature always resets perspective.",
    location: "Dolomites",
    media: [
      {
        url: "https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=1080&auto=format&fit=crop",
        publicId: "seed_post_lake_1",
      },
    ],
  },
  {
    slug: "seed-amber-dunes",
    username: "omar_lens",
    caption: "Long shadows across untouched ridges at dusk.",
    location: "Wadi Rum",
    media: [
      {
        url: "https://images.unsplash.com/photo-1500534623283-312aade485b7?w=1080&auto=format&fit=crop",
        publicId: "seed_post_dunes_1",
      },
    ],
  },
  {
    slug: "seed-vinyl-nights",
    username: "zoe_studio",
    caption: "Late-night analog synth session and warm tape saturation.",
    location: "Austin, TX",
    media: [
      {
        url: "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=1080&auto=format&fit=crop",
        publicId: "seed_post_vinyl_1",
      },
    ],
  },
  {
    slug: "seed-alpine-dawn",
    username: "lucas_vibe",
    caption: "First light over the ridge before the descent.",
    location: "Swiss Alps",
    media: [
      {
        url: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=1080&auto=format&fit=crop",
        publicId: "seed_post_alpine_1",
      },
    ],
  },
  {
    slug: "seed-spring-petals",
    username: "tara_bloom",
    caption: "Botanical textures in morning sun.",
    location: "Melbourne",
    media: [
      {
        url: "https://images.unsplash.com/photo-1490750967868-88aa4486c946?w=1080&auto=format&fit=crop",
        publicId: "seed_post_floral_1",
      },
    ],
  },
  {
    slug: "seed-paris-twilight",
    username: "claire_sky",
    caption: "Blue hour reflections and quiet bookshops.",
    location: "Paris, France",
    media: [
      {
        url: "https://images.unsplash.com/photo-1502602898657-3e91760cbb34?w=1080&auto=format&fit=crop",
        publicId: "seed_post_paris_1",
      },
      {
        url: "https://images.unsplash.com/photo-1509042239860-f550ce710b93?w=1080&auto=format&fit=crop",
        publicId: "seed_post_paris_2",
      },
    ],
  },
];

async function seedAdmin() {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_INITIAL_PASSWORD;

  if (
    !adminEmail ||
    !adminPassword ||
    isPlaceholder(adminEmail) ||
    isPlaceholder(adminPassword)
  ) {
    console.log(
      "Skipping admin seed: set valid ADMIN_EMAIL and ADMIN_INITIAL_PASSWORD in backend/.env to create the initial admin account."
    );
    return null;
  }

  const passwordHash = await bcrypt.hash(adminPassword, 12);

  const admin = await prisma.user.upsert({
    where: { email: adminEmail },
    create: {
      fullName: "Aura Administrator",
      username: "aura_admin",
      email: adminEmail,
      passwordHash,
      role: "ADMIN",
      isActive: true,
      emailVerified: true,
      emailVerifiedAt: new Date(),
      bio: "Aura platform administrator",
      profile: {
        create: {
          headline: "Platform Administrator",
        },
      },
    },
    update: {
      passwordHash,
      role: "ADMIN",
      isActive: true,
      emailVerified: true,
      emailVerifiedAt: new Date(),
    },
  });

  console.log(`Admin account ready: ${admin.email} (@${admin.username})`);
  return admin;
}

async function main() {
  console.log("Seeding Aura PostgreSQL database...");

  await seedAdmin();

  const demoPasswordPlain = process.env.SEED_DEMO_PASSWORD || "AuraDemo2026!";
  const demoPasswordHash = await bcrypt.hash(demoPasswordPlain, 10);

  const usersByUsername = {};

  for (const item of DEMO_USERS) {
    const user = await prisma.user.upsert({
      where: { email: item.email },
      create: {
        fullName: item.fullName,
        username: item.username,
        email: item.email,
        passwordHash: demoPasswordHash,
        avatarUrl: item.avatarUrl,
        avatarPublicId: `seed_avatar_${item.username}`,
        bio: item.bio,
        role: "USER",
        isActive: true,
        emailVerified: true,
        emailVerifiedAt: new Date(),
        profile: {
          create: {
            headline: item.headline,
            website: item.website,
            location: item.location,
            coverUrl: item.coverUrl,
            coverPublicId: `seed_cover_${item.username}`,
          },
        },
      },
      update: {
        fullName: item.fullName,
        avatarUrl: item.avatarUrl,
        bio: item.bio,
        emailVerified: true,
        isActive: true,
        profile: {
          upsert: {
            create: {
              headline: item.headline,
              website: item.website,
              location: item.location,
              coverUrl: item.coverUrl,
              coverPublicId: `seed_cover_${item.username}`,
            },
            update: {
              headline: item.headline,
              website: item.website,
              location: item.location,
              coverUrl: item.coverUrl,
            },
          },
        },
      },
    });
    usersByUsername[user.username] = user;
  }

  // Posts
  const postsBySlug = {};
  for (let i = 0; i < DEMO_POSTS.length; i += 1) {
    const p = DEMO_POSTS[i];
    const author = usersByUsername[p.username];
    if (!author) continue;

    let post = await prisma.post.findUnique({
      where: { shareSlug: p.slug },
      include: { media: true },
    });

    if (!post) {
      post = await prisma.post.create({
        data: {
          authorId: author.id,
          caption: p.caption,
          location: p.location,
          shareSlug: p.slug,
          createdAt: new Date(Date.now() - (i + 1) * 3 * 60 * 60 * 1000),
          media: {
            create: p.media.map((m, idx) => ({
              url: m.url,
              publicId: m.publicId,
              mediaType: "IMAGE",
              mimeType: "image/jpeg",
              order: idx,
            })),
          },
        },
        include: { media: true },
      });
    }
    postsBySlug[p.slug] = post;
  }

  // Follow graph
  const usernames = Object.keys(usersByUsername);
  const followPairs = [];
  for (let i = 0; i < usernames.length; i += 1) {
    for (let offset = 1; offset <= 4; offset += 1) {
      const targetUsername = usernames[(i + offset) % usernames.length];
      if (usernames[i] !== targetUsername) {
        followPairs.push([usernames[i], targetUsername]);
      }
    }
  }

  for (const [followerName, followingName] of followPairs) {
    const follower = usersByUsername[followerName];
    const following = usersByUsername[followingName];
    await prisma.follow.upsert({
      where: {
        followerId_followingId: {
          followerId: follower.id,
          followingId: following.id,
        },
      },
      create: {
        followerId: follower.id,
        followingId: following.id,
      },
      update: {},
    });
  }

  // Likes & Saved posts
  const allPosts = Object.values(postsBySlug);
  for (let i = 0; i < allPosts.length; i += 1) {
    const post = allPosts[i];
    for (let j = 0; j < 5; j += 1) {
      const liker = usersByUsername[usernames[(i + j + 1) % usernames.length]];
      await prisma.like.upsert({
        where: { postId_userId: { postId: post.id, userId: liker.id } },
        create: { postId: post.id, userId: liker.id },
        update: {},
      });
    }
    const saver = usersByUsername[usernames[(i + 2) % usernames.length]];
    await prisma.savedPost.upsert({
      where: { postId_userId: { postId: post.id, userId: saver.id } },
      create: { postId: post.id, userId: saver.id },
      update: {},
    });
  }

  // Comments (idempotent check)
  const sampleComments = [
    { slug: "seed-golden-hour-coast", username: "james_creates", content: "That light is unreal ✨" },
    { slug: "seed-golden-hour-coast", username: "nina_jpg", content: "This feels like a dream." },
    { slug: "seed-corner-of-calm", username: "maya_rose", content: "Love the clean studio energy!" },
    { slug: "seed-open-roads", username: "leo_frames", content: "35mm tones never miss." },
    { slug: "seed-midnight-peaks", username: "sana_art", content: "Saving this palette for inspiration." },
    { slug: "seed-ocean-currents", username: "aria_zen", content: "So calming and atmospheric." },
  ];

  for (const c of sampleComments) {
    const post = postsBySlug[c.slug];
    const author = usersByUsername[c.username];
    if (!post || !author) continue;
    const existing = await prisma.comment.findFirst({
      where: { postId: post.id, authorId: author.id, content: c.content },
    });
    if (!existing) {
      await prisma.comment.create({
        data: { postId: post.id, authorId: author.id, content: c.content },
      });
    }
  }

  // Stories (active 24h) & Highlights
  const storyDefs = [
    {
      username: "maya_rose",
      publicId: "seed_story_maya_1",
      mediaUrl: "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=900&auto=format&fit=crop",
      caption: "Evening tide check 🌊",
      highlightTitle: "Moments",
    },
    {
      username: "james_creates",
      publicId: "seed_story_james_1",
      mediaUrl: "https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=900&auto=format&fit=crop",
      caption: "Sketching new layouts",
      highlightTitle: "Studio",
    },
    {
      username: "nina_jpg",
      publicId: "seed_story_nina_1",
      mediaUrl: "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?w=900&auto=format&fit=crop",
      caption: "Trailhead at 6am",
      highlightTitle: "Places",
    },
    {
      username: "leo_frames",
      publicId: "seed_story_leo_1",
      mediaUrl: "https://images.unsplash.com/photo-1519681393784-d120267933ba?w=900&auto=format&fit=crop",
      caption: "Starry horizon",
      highlightTitle: "Nightfall",
    },
    {
      username: "sana_art",
      publicId: "seed_story_sana_1",
      mediaUrl: "https://images.unsplash.com/photo-1518837695005-2083093ee35b?w=900&auto=format&fit=crop",
      caption: "Color study #14",
      highlightTitle: "Palette",
    },
  ];

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  for (const s of storyDefs) {
    const author = usersByUsername[s.username];
    if (!author) continue;

    let story = await prisma.story.findFirst({
      where: { mediaPublicId: s.publicId },
    });

    if (!story) {
      story = await prisma.story.create({
        data: {
          authorId: author.id,
          mediaUrl: s.mediaUrl,
          mediaPublicId: s.publicId,
          mediaType: "IMAGE",
          caption: s.caption,
          expiresAt,
        },
      });
    } else {
      story = await prisma.story.update({
        where: { id: story.id },
        data: { expiresAt },
      });
    }

    // Add view from maya_rose or james_creates
    const viewer =
      author.username === "maya_rose"
        ? usersByUsername.james_creates
        : usersByUsername.maya_rose;
    await prisma.storyView.upsert({
      where: { storyId_viewerId: { storyId: story.id, viewerId: viewer.id } },
      create: { storyId: story.id, viewerId: viewer.id },
      update: {},
    });

    // Highlight
    let highlight = await prisma.highlight.findFirst({
      where: { userId: author.id, title: s.highlightTitle },
    });
    if (!highlight) {
      highlight = await prisma.highlight.create({
        data: {
          userId: author.id,
          title: s.highlightTitle,
          coverUrl: s.mediaUrl,
        },
      });
    }

    await prisma.highlightStory.upsert({
      where: {
        highlightId_storyId: { highlightId: highlight.id, storyId: story.id },
      },
      create: { highlightId: highlight.id, storyId: story.id, order: 0 },
      update: {},
    });
  }

  // Sample notifications & direct messages for maya_rose
  const maya = usersByUsername.maya_rose;
  const james = usersByUsername.james_creates;
  const nina = usersByUsername.nina_jpg;

  if (maya && james && nina && postsBySlug["seed-golden-hour-coast"]) {
    const post = postsBySlug["seed-golden-hour-coast"];
    const existingNotif = await prisma.notification.findFirst({
      where: { recipientId: maya.id, actorId: james.id, type: "LIKE" },
    });
    if (!existingNotif) {
      await prisma.notification.createMany({
        data: [
          {
            recipientId: maya.id,
            actorId: james.id,
            type: "LIKE",
            postId: post.id,
          },
          {
            recipientId: maya.id,
            actorId: nina.id,
            type: "COMMENT",
            postId: post.id,
            message: "This feels like a dream.",
          },
          {
            recipientId: maya.id,
            actorId: nina.id,
            type: "FOLLOW",
          },
        ],
      });
    }

    const existingDm = await prisma.directMessage.findFirst({
      where: { senderId: james.id, recipientId: maya.id },
    });
    if (!existingDm) {
      await prisma.directMessage.createMany({
        data: [
          {
            senderId: james.id,
            recipientId: maya.id,
            content: "Hey Maya! That coastal sunset shot was unreal ✨",
          },
          {
            senderId: maya.id,
            recipientId: james.id,
            content: "Thank you James! Loved your morning studio post too.",
          },
        ],
      });
    }
  }

  console.log(
    `Seed completed: ${DEMO_USERS.length} demo users, ${allPosts.length} posts, stories, highlights, follows, likes, comments, and notifications ready.`
  );
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
