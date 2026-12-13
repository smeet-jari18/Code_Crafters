/* ==========================================================================
   BriefReady — Demo Accounts, Onboarding Steps, Examples & Seed Projects
   ========================================================================== */

(function (global) {
  'use strict';

  var NS = global.BriefReady = global.BriefReady || {};

  var DEMO_ACCOUNTS = [
    {
      id: 'smeet',
      role: 'Design Lead',
      name: 'Smeet Jariwala',
      firstName: 'Smeet',
      initials: 'SJ',
      workspace: 'Studio North',
      email: 'smeet@studionorth.co',
      focus: 'Visual direction, brand tokens & client design reviews.',
      statusPill: 'briefs awaiting visual direction',
      statusIcon: 'frames'
    },
    {
      id: 'prince',
      role: 'Product Manager',
      name: 'Prince Rana',
      firstName: 'Prince',
      initials: 'PR',
      workspace: 'Kestrel Labs',
      email: 'prince@kestrellabs.io',
      focus: 'Scope boundaries, milestone sign-offs & stakeholder alignment.',
      statusPill: 'briefs awaiting scope review',
      statusIcon: 'checklist'
    },
    {
      id: 'shivansh',
      role: 'Agency Producer',
      name: 'Shivansh Gupta',
      firstName: 'Shivansh',
      initials: 'SG',
      workspace: 'Forma Works',
      email: 'shivansh@formaworks.com',
      focus: 'Deliverable timelines, resource allocation & client approvals.',
      statusPill: 'timelines pending confirmation',
      statusIcon: 'schedule'
    },
    {
      id: 'omkar',
      role: 'Solo Freelancer',
      name: 'Omkar Solat',
      firstName: 'Omkar',
      initials: 'OS',
      workspace: 'Independent',
      email: 'omkar@omkarcreative.design',
      focus: 'Project intake, quote verification & clear revision limits.',
      statusPill: 'draft briefs open for review',
      statusIcon: 'edit_note'
    },
    {
      id: 'prafull',
      role: 'Client',
      name: 'Prafull Mayank Singh',
      firstName: 'Prafull',
      initials: 'PS',
      workspace: 'Crumb & Co. Bakery',
      email: 'prafull@crumbandco.com',
      focus: 'Reviewing open questions, confirming copy & approving proofs.',
      statusPill: 'briefs awaiting your feedback',
      statusIcon: 'verified'
    }
  ];

  var EXAMPLE_REQUESTS = [
    {
      id: 'ex-bakery',
      title: 'Bakery website',
      icon: 'storefront',
      badgeTone: 'soft',
      badgeLabel: '4 unclear · Ready 2/9',
      subtitle: 'Online cake ordering with a tight launch window.',
      text: 'Hi! We need a modern website for our bakery quickly. It needs to look premium and stay flexible so customers can order cakes online. Need this ASAP.'
    },
    {
      id: 'ex-logo',
      title: 'Logo refresh',
      icon: 'draw',
      badgeTone: 'confirmed',
      badgeLabel: '1 unclear · Ready 4/9',
      subtitle: 'Timeless mark for packaging and digital channels.',
      text: 'We want to refresh our studio logo so it feels more timeless and works well on both packaging and social profiles. Target audience is independent cafes. Budget is £1,800. Open to exploring new typography.'
    },
    {
      id: 'ex-poster',
      title: 'Event poster',
      icon: 'article',
      badgeTone: 'sand',
      badgeLabel: '2 unclear · Ready 2/9',
      subtitle: 'Print-ready neighbourhood market announcement.',
      text: 'Can you design an A2 poster for our neighbourhood autumn market? Needs to list 12 vendors, live music times, and look inviting on shop windows. Need it soon!'
    }
  ];

  var SAMPLE_REPLIES = {
    bakery_concise: {
      label: 'Standard reply (screenshot demo)',
      text: '5 pages: home, menu, order, about, contact. We need it live by 20 December. Budget is around £2,500–£3,000. Our audience is local families and wedding cake buyers. We love clean serif menus like Tartine Bakery.'
    },
    bakery_full: {
      label: 'Full reply (adds assets & sign-off → 8/9)',
      text: '5 pages: home, menu, order, about, contact. We need it live by 20 December. Budget is around £2,500–£3,000. Our audience is local families and wedding cake buyers. We love clean serif menus like Tartine Bakery. We will provide product photos and copy, and final sign-off is with Prafull Mayank Singh.'
    },
    generic: {
      label: 'Sample concrete reply',
      text: '4 pages: home, services, gallery, contact. Target launch is 15 January 2027. Budget is £3,200. Target audience is local homeowners. We love clean layouts like Kinfolk Studio. Hosted on Webflow and final sign-off is with Shivansh Gupata.'
    }
  };

  var RADAR_SAMPLE_MESSAGES = {
    'proj-bakery': 'Hey! Quick update — can we also add a blog and online payments for gift cards? And we actually need to launch 10 December now. Same 5 pages as before.',
    'proj-poster': 'Quick update before print — can we also add a QR code to our map and change the print deadline to 14 December? Keep the A3 layout and 12 vendors.',
    'proj-logo': 'Hello! Could we also add a newsletter signup template and change the deadline to 18 December? Same £2,200 budget as before.',
    default: 'Quick update — can we also add a blog section and move the launch date to 10 January 2027? Keep the same core pages.'
  };

  var ONBOARDING_STEPS = [
    {
      num: 1,
      label: "Quote what's confirmed",
      title: "Quote what's\nconfirmed",
      description: "Every confirmed detail comes with the client's exact words.",
      kicker: "Step 1 · Quote what's confirmed"
    },
    {
      num: 2,
      label: "Flag what's unclear",
      title: "Flag what's\nunclear",
      description: 'Vague words like “modern”, “ASAP”, and “flexible” are highlighted automatically — never quietly guessed.',
      kicker: "Step 2 · Flag what's unclear"
    },
    {
      num: 3,
      label: 'Ask before you start',
      title: 'Ask before\nyou start',
      description: 'Copy prioritized questions, paste the client’s reply, and merge verified answers without overwriting conflicts.',
      kicker: 'Step 3 · Ask before you start'
    }
  ];

  function createSeedProjects() {
    return [
      {
        id: 'proj-bakery',
        title: 'Bakery website',
        subtitle: 'Online cake ordering',
        clientName: 'Crumb & Co. Bakery',
        updatedLabel: 'Today',
        updatedAt: '2026-12-06T09:40:00.000Z',
        createdAt: '2026-12-06T09:15:00.000Z',
        sourceLabel: 'Client inquiry · Message',
        requestText: 'Hi! We need a modern website for our bakery quickly. It needs to look premium and stay flexible so customers can order cakes online. Need this ASAP.',
        replies: [],
        resolutions: {},
        pinnedFindings: [],
        addedQuestions: [],
        excludedQuestionIds: [],
        customQuestions: [],
        draftEdits: {},
        editHistory: [],
        editFuture: [],
        checklistOverrides: {},
        customChecklistItems: [],
        statusOverride: null,
        // Pre-staged agreed reference baseline so Radar screen mirrors the repository design right away
        agreedBaseline: {
          projectId: 'proj-bakery',
          title: 'Bakery website',
          agreedAt: '2026-11-12T14:00:00.000Z',
          agreedDateLabel: '12 Nov',
          score: 9,
          verified: true,
          isSampleBaseline: true,
          specs: {
            pages: '5 pages',
            primaryFeature: 'Online ordering',
            features: ['Online cake ordering', 'Online ordering'],
            featureTopics: ['feat_cake_order', 'feat_online_order'],
            timeline: '20 December',
            budget: '£2,500–£3,000',
            style: 'Clean serif menus like Tartine Bakery',
            hosting: 'Shopify',
            approval: 'Prafull Mayank Singh',
            audience: 'Local families and wedding cake buyers'
          },
          summaryItems: [
            { key: 'Pages', value: '5 pages' },
            { key: 'Core feature', value: 'Online ordering' },
            { key: 'Target launch', value: '20 December' },
            { key: 'Budget', value: '£2,500–£3,000' }
          ]
        }
      },
      {
        id: 'proj-logo',
        title: 'Logo refresh',
        subtitle: 'Packaging & social typography',
        clientName: 'Alder Roastery',
        updatedLabel: 'Yesterday',
        updatedAt: '2026-12-05T16:20:00.000Z',
        createdAt: '2026-12-04T11:00:00.000Z',
        sourceLabel: 'Client email',
        requestText: 'Can we freshen up our mark so it feels bolder and works across packaging and social profiles? We want high-contrast serif typography inspired by Monocle Press. Target audience is independent cafes and specialty coffee buyers. We will provide final brand assets by Monday. Budget is £2,200. Target launch is 28 December. Final sign-off is with Prince Rana.',
        replies: [],
        resolutions: {},
        pinnedFindings: ['f-conf-1'],
        addedQuestions: [],
        excludedQuestionIds: [],
        customQuestions: [],
        draftEdits: {},
        editHistory: [],
        editFuture: [],
        checklistOverrides: {},
        customChecklistItems: [],
        statusOverride: null,
        agreedBaseline: null
      },
      {
        id: 'proj-poster',
        title: 'Saturday market poster',
        subtitle: 'A3 print layout',
        clientName: 'Westfield Market',
        updatedLabel: '12 Nov',
        updatedAt: '2026-11-12T17:10:00.000Z',
        createdAt: '2026-11-10T10:30:00.000Z',
        sourceLabel: 'Email thread',
        requestText: 'Need an A3 poster for Saturday market to list 12 vendors and live music times. Target audience is local residents and weekend visitors. Style should use warm earth tones and high-contrast serif headings inspired by Borough Market. We will provide the vendor list and photos. Launch by 19 December. Budget is £850. Print-ready PDF with 3mm bleed for local printer. Final sign-off is with Hannah Cole.',
        replies: [],
        resolutions: {},
        pinnedFindings: [],
        addedQuestions: [],
        excludedQuestionIds: [],
        customQuestions: [],
        draftEdits: {},
        editHistory: [],
        editFuture: [],
        checklistOverrides: {},
        customChecklistItems: [],
        statusOverride: 'agreed',
        agreedBaseline: {
          projectId: 'proj-poster',
          title: 'Saturday market poster',
          agreedAt: '2026-11-12T17:10:00.000Z',
          agreedDateLabel: '12 Nov',
          score: 9,
          verified: true,
          specs: {
            pages: 'A3 poster (1 sheet)',
            primaryFeature: 'List 12 vendors & live music times',
            features: ['Print & packaging outputs', 'List 12 vendors', 'Live music times'],
            featureTopics: ['feat_print_specs'],
            timeline: '19 December',
            budget: '£850',
            style: 'Warm earth tones and high-contrast serif headings',
            hosting: 'Print-ready PDF with 3mm bleed',
            approval: 'Hannah Cole',
            audience: 'Local residents and weekend visitors'
          },
          summaryItems: [
            { key: 'Format', value: 'A3 print layout' },
            { key: 'Content', value: '12 vendors & music times' },
            { key: 'Deadline', value: '19 December' },
            { key: 'Budget', value: '£850' }
          ]
        }
      },
      {
        id: 'proj-dental',
        title: 'Dental clinic booking',
        subtitle: 'Patient appointment flow',
        clientName: 'Harbour Dental Care',
        updatedLabel: '9 Nov',
        updatedAt: '2026-11-09T13:05:00.000Z',
        createdAt: '2026-11-09T09:00:00.000Z',
        sourceLabel: 'Intake notes',
        requestText: 'Patients need to book hygienist slots online on our dental clinic booking site. 6 pages: home, treatments, dentists, booking, faq, contact. Target audience is existing patients and new patients. Hosted on Webflow. Need it to feel clean and modern, budget is flexible, ideally launch before the holidays.',
        replies: [],
        resolutions: {},
        pinnedFindings: [],
        addedQuestions: [],
        excludedQuestionIds: [],
        customQuestions: [],
        draftEdits: {},
        editHistory: [],
        editFuture: [],
        checklistOverrides: {},
        customChecklistItems: [],
        statusOverride: null,
        agreedBaseline: null
      },
      {
        id: 'proj-coffee',
        title: 'Coffee roaster packaging',
        subtitle: 'Three 250g matte bags',
        clientName: 'Kiln Coffee Co.',
        updatedLabel: '4 Nov',
        updatedAt: '2026-11-04T15:40:00.000Z',
        createdAt: '2026-11-02T12:15:00.000Z',
        sourceLabel: 'Client email',
        requestText: 'Three 250g bags, matte finish with foil stamp and nutritional panel plus barcode placement. Target audience is specialty coffee buyers. All copy is ready and attached. Delivery by 12 January 2027. Budget is £3,400. Final sign-off is with David Park.',
        replies: [],
        resolutions: {},
        pinnedFindings: [],
        addedQuestions: [],
        excludedQuestionIds: [],
        customQuestions: [],
        draftEdits: {},
        editHistory: [],
        editFuture: [],
        checklistOverrides: {},
        customChecklistItems: [],
        statusOverride: null,
        agreedBaseline: null
      }
    ];
  }

  NS.Data = {
    DEMO_ACCOUNTS: DEMO_ACCOUNTS,
    EXAMPLE_REQUESTS: EXAMPLE_REQUESTS,
    SAMPLE_REPLIES: SAMPLE_REPLIES,
    RADAR_SAMPLE_MESSAGES: RADAR_SAMPLE_MESSAGES,
    ONBOARDING_STEPS: ONBOARDING_STEPS,
    createSeedProjects: createSeedProjects
  };
})(window);
