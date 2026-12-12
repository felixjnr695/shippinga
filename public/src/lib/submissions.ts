import { publicApi } from './api';

export type FormKind = 'contact' | 'quote' | 'carrier';
export type SubmissionResult = { reference: string };

function clean(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

export async function submitInquiry(kind: FormKind, data: Record<string, string>): Promise<SubmissionResult> {
  if (kind === 'quote') {
    const cargoParts = [
      clean(data.cargoDetails),
      clean(data.readyDate) && `Ready date: ${clean(data.readyDate)}`,
      clean(data.notes) && `Notes: ${clean(data.notes)}`,
    ].filter(Boolean);
    const result = await publicApi.submitQuote({
      company: clean(data.company),
      name: clean(data.name),
      email: clean(data.email),
      phone: clean(data.phone),
      origin: clean(data.origin),
      destination: clean(data.destination),
      shipment_type: clean(data.shipmentType),
      cargo_details: cargoParts.join('\n'),
      notes: [clean(data.preference) && `Contact preference: ${clean(data.preference)}`].filter(Boolean).join('\n'),
    });
    return { reference: result.reference };
  }

  const isCarrier = kind === 'carrier';
  const topic = isCarrier ? 'Carrier partnership' : clean(data.inquiryType) || 'General enquiry';
  const messageParts = isCarrier
    ? [
        clean(data.contactName) && `Contact name: ${clean(data.contactName)}`,
        clean(data.phone) && `Phone: ${clean(data.phone)}`,
        clean(data.province) && `Country/region: ${clean(data.province)}`,
        clean(data.citiesServed) && `Coverage/trade lanes: ${clean(data.citiesServed)}`,
        clean(data.fleetSize) && `Fleet size: ${clean(data.fleetSize)}`,
        clean(data.vehicleTypes) && `Freight modes/equipment: ${clean(data.vehicleTypes)}`,
        clean(data.capacity) && `Current capacity: ${clean(data.capacity)}`,
        clean(data.yearsOperating) && `Years operating: ${clean(data.yearsOperating)}`,
        clean(data.message),
      ].filter(Boolean)
    : [clean(data.phone) && `Phone: ${clean(data.phone)}`, clean(data.message)].filter(Boolean);

  const result = await publicApi.submitContact({
    name: clean(isCarrier ? data.contactName || data.company : data.name),
    email: clean(data.email),
    company: clean(data.company),
    topic,
    message: messageParts.join('\n'),
  });
  return { reference: result.reference };
}

export type DriverApplication = {
  name: string;
  email: string;
  phone: string;
  city: string;
  province: string;
  workAuthorization: string;
  validLicence: string;
  vehicleType: string;
  vehicleName: string;
  weeklyAvailability: string;
  experience: string;
  emergencyContact: string;
  message: string;
};

export async function submitDriverApplication(data: DriverApplication): Promise<SubmissionResult> {
  const message = [
    'DRIVER APPLICATION',
    `Name: ${clean(data.name)}`,
    `Phone: ${clean(data.phone)}`,
    `Location: ${clean(data.city)}, ${clean(data.province)}`,
    `Legally authorized to work: ${clean(data.workAuthorization)}`,
    `Valid driver licence: ${clean(data.validLicence)}`,
    `Equipment type: ${clean(data.vehicleType)}`,
    `Equipment details: ${clean(data.vehicleName)}`,
    `Weekly availability: ${clean(data.weeklyAvailability)}`,
    `Freight experience: ${clean(data.experience) || 'Not provided'}`,
    `Emergency contact: ${clean(data.emergencyContact)}`,
    `Additional notes: ${clean(data.message) || 'Not provided'}`,
  ].join('\n');

  const result = await publicApi.submitContact({
    name: clean(data.name),
    email: clean(data.email),
    company: '',
    topic: 'Driver application',
    message,
  });
  return { reference: result.reference };
}
