// Context wording for the shipped pool (M4: "at least 40 context templates"). The 12 simulation families in engine/scenario.mjs (text, metric,
// control-rate range) are untouched, so the random stream and every scratch-pool number stay byte-identical. Each family has 5 wordings of the
// same kind of change on the same metric (so the rate range still fits); the first is the family text itself. A wording is assigned AFTER a
// scenario is accepted, from the day order, with no random draw (engine/generate.mjs, assignContexts). Fictional only: no real company, product
// or person (PRD 6, C11).
export const CONTEXT_VARIANTS = {
  'Checkout page: moved the coupon box below the order summary': [
    'Checkout page: moved the coupon box below the order summary',
    'Checkout page: collapsed the coupon box behind a link',
    'Checkout page: guest checkout button above the login form',
    'Checkout page: trust badges next to the pay button',
    'Checkout page: address autofill on by default',
  ],
  'Sign-up form: cut the fields from six to four': [
    'Sign-up form: cut the fields from six to four',
    'Sign-up form: password strength hint shown while typing',
    'Sign-up form: one page instead of two steps',
    'Sign-up form: social proof line under the button',
    'Sign-up form: optional fields moved to after sign-up',
  ],
  'Pricing page: put the annual plan first': [
    'Pricing page: put the annual plan first',
    'Pricing page: highlighted the middle plan',
    'Pricing page: billing toggle defaults to annual',
    'Pricing page: shorter feature list per plan',
    'Pricing page: free-trial note under every plan',
  ],
  'Product page: larger photos above the fold': [
    'Product page: larger photos above the fold',
    'Product page: sticky add-to-basket button on scroll',
    'Product page: delivery date shown next to the price',
    'Product page: review summary moved above the description',
    'Product page: size guide opens inline',
  ],
  'Onboarding: replaced the video tour with a checklist': [
    'Onboarding: replaced the video tour with a checklist',
    'Onboarding: first task prefilled with sample data',
    'Onboarding: welcome email on day 1 instead of day 3',
    'Onboarding: progress bar on the setup steps',
    'Onboarding: skip button hidden on the first step',
  ],
  'Weekly email: shorter subject line': [
    'Weekly email: shorter subject line',
    'Weekly email: one button instead of a link list',
    'Weekly email: sent at 8 am instead of 5 pm',
    'Weekly email: first name in the greeting',
    'Weekly email: plain text layout instead of a header image',
  ],
  'Search box: show recent searches on focus': [
    'Search box: show recent searches on focus',
    'Search box: suggestions after one letter instead of three',
    'Search box: category filter beside the box',
    'Search box: spelling correction when there are no results',
    'Search box: wider box on the home page',
  ],
  'Landing page: one button instead of two': [
    'Landing page: one button instead of two',
    'Landing page: headline rewritten around the outcome',
    'Landing page: customer logos moved below the form',
    'Landing page: form fields shown without a click',
    'Landing page: shorter hero text',
  ],
  'Cart: free-shipping progress bar': [
    'Cart: free-shipping progress bar',
    'Cart: saved-for-later items moved under the total',
    'Cart: estimated delivery date next to each item',
    'Cart: checkout button repeated above the item list',
    'Cart: coupon field hidden until clicked',
  ],
  'Settings: moved the upgrade link into the sidebar': [
    'Settings: moved the upgrade link into the sidebar',
    'Settings: usage meter with an upgrade prompt at 80 percent',
    'Settings: upgrade banner can be dismissed for 30 days',
    'Settings: plan name shown in the page header',
    'Settings: compare-plans link next to the storage limit',
  ],
  'Mobile menu: bottom tab bar instead of a hamburger': [
    'Mobile menu: bottom tab bar instead of a hamburger',
    'Mobile menu: search icon added to the top bar',
    'Mobile menu: most visited pages pinned at the top',
    'Mobile menu: menu opens as a full-screen list',
    'Mobile menu: swipe between sections',
  ],
  'Receipt page: referral prompt after purchase': [
    'Receipt page: referral prompt after purchase',
    'Receipt page: share link copied with one tap',
    'Receipt page: referral reward shown as a coupon',
    'Receipt page: referral prompt above the order details',
    'Receipt page: share-by-message text pre-filled',
  ],
};

// Every template with its family (the family text is the simulation context text).
export function contextTemplates() {
  return Object.entries(CONTEXT_VARIANTS).flatMap(([family, list]) => list.map((text) => ({ text, family })));
}
