/**
 * Single source of truth for GTN public business details.
 *
 * Values left empty are unconfirmed and are not rendered. Set them only when a
 * real, approved GTN contact detail is available. Do not invent addresses,
 * phone numbers, offices or coverage.
 */
export const siteConfig = {
  companyName: 'Global Transport Network',
  shortName: 'GTN',
  legalName: 'Global Transport Network',
  tagline: 'One shipment. One journey.',
  mainLine: 'International freight and logistics, coordinated as one connected journey.',
  valueProp:
    'Global Transport Network coordinates freight and logistics across borders with care, clarity and continuity. From preparation to final delivery, we keep every movement connected.',
  /** Public contact email. Leave empty until an approved GTN inbox is confirmed. */
  businessEmail: '',
  /** Public business phone. Leave empty until an approved number is confirmed. */
  businessPhone: '',
  /** Public business phone in E.164 format. Used only when businessPhone is set. */
  businessPhoneE164: '',
  linkedinCompanyUrl: '',
  siteUrl: 'https://globaltransportnetwork.org',
} as const;

const isPlaceholder = (value: string) => !value || /^\[.*\]$/.test(value.trim());

export const hasEmail = () => !isPlaceholder(siteConfig.businessEmail);
export const hasPhone = () => !isPlaceholder(siteConfig.businessPhone);
export const hasLinkedIn = () => !isPlaceholder(siteConfig.linkedinCompanyUrl) && /^https:\/\//.test(siteConfig.linkedinCompanyUrl);
export const mailHref = () => (hasEmail() ? `mailto:${siteConfig.businessEmail}` : null);
export const phoneHref = () => (hasPhone() ? `tel:${siteConfig.businessPhoneE164 || siteConfig.businessPhone}` : null);

export const companyContent = {
  mission:
    'To coordinate international freight and logistics as one connected journey — with clear communication, careful handling and continuity from origin to destination.',
  vision:
    'To build a dependable transport network where every shipment, partner and customer is connected by visible, responsive operations.',
};
