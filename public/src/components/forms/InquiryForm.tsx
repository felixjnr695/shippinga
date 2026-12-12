import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Check, ArrowRight, ArrowLeft } from 'lucide-react';
import { submitDriverApplication, submitInquiry, type DriverApplication, type FormKind } from '../../lib/submissions';
import { PublicApiError } from '../../lib/api';

const field = z.string().trim().max(500, 'Please use fewer than 500 characters.');
const schema = z.object({
  name: field,
  company: field,
  contactName: field,
  email: z.union([z.literal(''), z.email('Enter a valid email.')]),
  phone: field,
  inquiryType: field,
  province: field,
  city: field,
  citiesServed: field,
  fleetSize: field,
  vehicleTypes: field,
  capacity: field,
  yearsOperating: field,
  vehicleType: field,
  availability: field,
  experience: field,
  message: field.max(2000),
  website: field,
});
type Values = z.infer<typeof schema>;
type Key = keyof Values;
const defaults: Values = {
  name: '', company: '', contactName: '', email: '', phone: '', inquiryType: '', province: '', city: '',
  citiesServed: '', fleetSize: '', vehicleTypes: '', capacity: '', yearsOperating: '', vehicleType: '',
  availability: '', experience: '', message: '', website: '',
};
const fields: Record<Exclude<FormKind, 'quote'>, Array<{ key: Key; label: string; required?: boolean; type?: string; options?: string[] }>> = {
  contact: [
    { key: 'name', label: 'Name', required: true },
    { key: 'company', label: 'Company' },
    { key: 'email', label: 'Email', required: true, type: 'email' },
    { key: 'phone', label: 'Phone', required: true, type: 'tel' },
    { key: 'inquiryType', label: 'Inquiry Type', options: ['Freight quote', 'Shipment support', 'Tracking help', 'Carrier / partner', 'General enquiry'] },
    { key: 'message', label: 'Message', required: true, type: 'textarea' },
  ],
  carrier: [
    { key: 'company', label: 'Company Name', required: true },
    { key: 'contactName', label: 'Contact Name', required: true },
    { key: 'email', label: 'Email', required: true, type: 'email' },
    { key: 'phone', label: 'Phone', required: true, type: 'tel' },
    { key: 'province', label: 'Country / Region', required: true },
    { key: 'citiesServed', label: 'Coverage / Trade Lanes' },
    { key: 'fleetSize', label: 'Fleet Size' },
    { key: 'vehicleTypes', label: 'Freight Modes / Equipment' },
    { key: 'capacity', label: 'Current Capacity' },
    { key: 'yearsOperating', label: 'Years Operating' },
    { key: 'message', label: 'Additional Details', type: 'textarea' },
  ],
};

function ErrorNote({ message }: { message: string }) {
  if (!message) return null;
  return <p className="form-error" role="alert">{message}</p>;
}

export function InquiryForm({ kind }: { kind: Exclude<FormKind, 'quote'> | 'driver' }) {
  return kind === 'driver' ? <DriverForm /> : <InquiryFormFields kind={kind} />;
}

function InquiryFormFields({ kind }: { kind: Exclude<FormKind, 'quote'> }) {
  const [sent, setSent] = useState(false);
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const formSchema = schema.superRefine((data, ctx) => {
    for (const f of fields[kind]) {
      if (f.required && !data[f.key].trim()) ctx.addIssue({ code: 'custom', path: [f.key], message: 'This field is required.' });
    }
  });
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<Values>({ resolver: zodResolver(formSchema), defaultValues: defaults });
  const onSubmit = async (data: Values) => {
    if (data.website) return;
    setError('');
    try {
      const result = await submitInquiry(kind, data);
      setReference(result.reference);
      setSent(true);
    } catch (err) {
      setError(err instanceof PublicApiError ? err.message : 'Your message could not be sent. Please try again.');
    }
  };
  if (sent) {
    return <div className="form-success" role="status"><span><Check aria-hidden="true" /></span><h3>Message received.</h3><p>Thank you. Your reference is <strong>{reference}</strong>. Our team will review your message and reply to the email address you provided.</p><button type="button" onClick={() => setSent(false)} className="button button--primary">Send another message</button></div>;
  }
  return <form className="inquiry-form" onSubmit={handleSubmit(onSubmit)} noValidate>
    <div className="form-grid">{fields[kind].map(f => <label className={f.type === 'textarea' ? 'full' : ''} key={f.key}><span>{f.label}{f.required && ' *'}</span>{f.type === 'textarea' ? <textarea {...register(f.key)} rows={5} required={f.required} /> : f.options ? <select {...register(f.key)} required={f.required}><option value="">Select an option</option>{f.options.map(option => <option key={option}>{option}</option>)}</select> : <input {...register(f.key)} type={f.type || 'text'} required={f.required} />}<small>{errors[f.key]?.message}</small></label>)}</div>
    <input className="honeypot" {...register('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" />
    <ErrorNote message={error} />
    <p className="form-note">Your message is sent securely to the GTN team and recorded for follow-up.</p>
    <button className="button button--primary" disabled={isSubmitting} type="submit">{isSubmitting ? 'Sending…' : 'Send message'} <ArrowRight size={17} /></button>
  </form>;
}

const requiredDriverField = z.string().trim().min(1, 'This field is required.').max(500, 'Please use fewer than 500 characters.');
const driverSchema = z.object({
  name: requiredDriverField,
  email: z.email('Enter a valid email.'),
  phone: requiredDriverField.min(7, 'Enter a valid phone number.'),
  city: requiredDriverField,
  province: requiredDriverField,
  workAuthorization: z.string().refine((value: string): boolean => value === 'Yes' || value === 'No' || value === 'Not sure', 'Select an option.'),
  validLicence: z.string().refine((value: string): boolean => value === 'Yes' || value === 'No', 'Select Yes or No.'),
  vehicleType: requiredDriverField,
  vehicleName: requiredDriverField,
  weeklyAvailability: requiredDriverField,
  experience: z.string().trim().max(2000, 'Please use fewer than 2000 characters.'),
  emergencyContact: requiredDriverField,
  message: z.string().trim().max(2000, 'Please use fewer than 2000 characters.'),
  website: z.string(),
});
type DriverValues = z.infer<typeof driverSchema>;
const driverDefaults: DriverValues = { name: '', email: '', phone: '', city: '', province: '', workAuthorization: '', validLicence: '', vehicleType: '', vehicleName: '', weeklyAvailability: '', experience: '', emergencyContact: '', message: '', website: '' };
const vehicleOptions = ['Box truck', 'Straight truck', 'Tractor-trailer', 'Sprinter / cargo van', 'Refrigerated trailer', 'Flatbed', 'Other'];
const weeklyOptions = Array.from({ length: 7 }, (_, index) => `${index + 1} day${index === 0 ? '' : 's'} per week`);

function DriverForm() {
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<DriverValues>({ resolver: zodResolver(driverSchema), defaultValues: driverDefaults });
  const onSubmit = async (data: DriverValues) => {
    if (data.website) return;
    setError('');
    try {
      const result = await submitDriverApplication(data as DriverApplication);
      setReference(result.reference);
    } catch (err) {
      setError(err instanceof PublicApiError ? err.message : 'Your details could not be sent. Please try again.');
    }
  };
  if (reference) {
    return <div className="form-success" role="status"><span><Check aria-hidden="true" /></span><h3>Details received.</h3><p>Thank you. Your reference is <strong>{reference}</strong>. Our team will review your details and follow up where there is a fit.</p><button type="button" className="button button--primary" onClick={() => setReference('')}>Submit another response</button></div>;
  }
  return <form className="inquiry-form" onSubmit={handleSubmit(onSubmit)} noValidate>
    <div className="form-grid">
      <label><span>Full Name *</span><input {...register('name')} required /><small>{errors.name?.message}</small></label>
      <label><span>Email *</span><input {...register('email')} type="email" required /><small>{errors.email?.message}</small></label>
      <label><span>Phone *</span><input {...register('phone')} type="tel" required /><small>{errors.phone?.message}</small></label>
      <label><span>City / Base *</span><input {...register('city')} required /><small>{errors.city?.message}</small></label>
      <label><span>Country / Region *</span><input {...register('province')} required /><small>{errors.province?.message}</small></label>
      <label><span>Authorized to work in your operating region? *</span><select {...register('workAuthorization')} required><option value="">Select an option</option><option>Yes</option><option>No</option><option>Not sure</option></select><small>{errors.workAuthorization?.message}</small></label>
      <label><span>Valid commercial driver’s licence? *</span><select {...register('validLicence')} required><option value="">Select Yes or No</option><option>Yes</option><option>No</option></select><small>{errors.validLicence?.message}</small></label>
      <label><span>Equipment Type *</span><select {...register('vehicleType')} required><option value="">Select equipment type</option>{vehicleOptions.map(option => <option key={option}>{option}</option>)}</select><small>{errors.vehicleType?.message}</small></label>
      <label><span>Equipment Details *</span><input {...register('vehicleName')} placeholder="Make/model, capacity or ownership" required /><small>{errors.vehicleName?.message}</small></label>
      <label><span>Weekly Availability *</span><select {...register('weeklyAvailability')} required><option value="">Select availability</option>{weeklyOptions.map(option => <option key={option}>{option}</option>)}</select><small>{errors.weeklyAvailability?.message}</small></label>
      <label className="full"><span>Freight Experience</span><textarea {...register('experience')} rows={5} placeholder="Tell us about your freight, transport, owner-operator or carrier experience." /><small>{errors.experience?.message}</small></label>
      <label><span>Emergency Contact *</span><input {...register('emergencyContact')} placeholder="Name and phone number" required /><small>{errors.emergencyContact?.message}</small></label>
      <label className="full"><span>Additional Notes</span><textarea {...register('message')} rows={5} /><small>{errors.message?.message}</small></label>
    </div>
    <input className="honeypot" {...register('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" />
    <ErrorNote message={error} />
    <p className="form-note">Your details are sent securely to the GTN operations team for review. This is not an offer of work.</p>
    <button className="button button--primary" disabled={isSubmitting} type="submit">{isSubmitting ? 'Sending…' : 'Submit details'} <ArrowRight size={17} /></button>
  </form>;
}

const quoteSchema = z.object({
  company: z.string().trim().min(2, 'Enter your company name.'),
  name: z.string().trim().min(2, 'Enter your name.'),
  email: z.email('Enter a valid business email.'),
  phone: z.string().trim().min(7, 'Enter a valid phone number.'),
  origin: z.string().trim().min(2, 'Enter the origin.'),
  destination: z.string().trim().min(2, 'Enter the destination.'),
  shipmentType: z.string().trim().min(1, 'Select a shipment type.'),
  cargoDetails: z.string().trim().min(5, 'Describe the cargo and its dimensions or weight.'),
  readyDate: z.string().trim(),
  notes: z.string().trim().max(2000),
  preference: z.string(),
});
type QuoteValues = z.infer<typeof quoteSchema>;
const quoteDefaults: QuoteValues = { company: '', name: '', email: '', phone: '', origin: '', destination: '', shipmentType: '', cargoDetails: '', readyDate: '', notes: '', preference: 'Email' };
const quoteSteps = [
  { title: 'Your details', fields: [['company', 'Company Name'], ['name', 'Contact Name'], ['email', 'Business Email'], ['phone', 'Phone']] },
  { title: 'Route', fields: [['origin', 'Origin City / Country'], ['destination', 'Destination City / Country']] },
  { title: 'Freight requirements', fields: [['shipmentType', 'Shipment Type'], ['cargoDetails', 'Cargo Details'], ['readyDate', 'Ready Date']] },
  { title: 'Additional information', fields: [['notes', 'Notes'], ['preference', 'Contact Preference']] },
] as const;

export function QuoteForm() {
  const [step, setStep] = useState(0);
  const [sent, setSent] = useState(false);
  const [reference, setReference] = useState('');
  const [error, setError] = useState('');
  const { register, trigger, getValues, handleSubmit, formState: { errors, isSubmitting } } = useForm<QuoteValues>({ resolver: zodResolver(quoteSchema), defaultValues: quoteDefaults, mode: 'onTouched' });
  const next = async () => {
    const names = quoteSteps[step].fields.map(f => f[0]) as (keyof QuoteValues)[];
    if (await trigger(names)) setStep(step + 1);
  };
  const submit = async (data: QuoteValues) => {
    setError('');
    try {
      const result = await submitInquiry('quote', data);
      setReference(result.reference);
      setSent(true);
    } catch (err) {
      setError(err instanceof PublicApiError ? err.message : 'Your quote request could not be sent. Please try again.');
    }
  };
  if (sent) {
    return <div className="form-success" role="status"><span><Check aria-hidden="true" /></span><h3>Quote request received.</h3><p>Thank you. Your reference is <strong>{reference}</strong>. The GTN team will review your requirements and follow up by email.</p><button type="button" className="button button--primary" onClick={() => { setSent(false); setStep(0); setReference(''); }}>Start another request</button></div>;
  }
  return <form className="quote-form" onSubmit={handleSubmit(submit)} noValidate>
    <div className="quote-progress" aria-label={`Step ${step + 1} of 5`}>{['Your details', 'Route', 'Freight', 'Details', 'Review'].map((label, i) => <div className={i <= step ? 'active' : ''} key={label}><span>{i < step ? <Check size={14} /> : `0${i + 1}`}</span><small>{label}</small></div>)}</div>
    {step < 4 ? <>
      <div className="form-step-heading"><span>STEP 0{step + 1} / 05</span><h2>{quoteSteps[step].title}</h2></div>
      <div className="form-grid">{quoteSteps[step].fields.map(([key, label]) => <label key={key} className={key === 'notes' || key === 'cargoDetails' ? 'full' : ''}><span>{label}{key !== 'notes' && key !== 'readyDate' && ' *'}</span>{key === 'notes' || key === 'cargoDetails' ? <textarea rows={5} {...register(key)} placeholder={key === 'cargoDetails' ? 'Describe the goods, packaging, approximate weight and dimensions.' : 'Anything else the team should know?'} /> : ['shipmentType', 'preference'].includes(key) ? <select {...register(key)}>{(key === 'shipmentType' ? ['Air freight', 'Ocean freight', 'Road freight', 'Multimodal', 'Not sure yet'] : ['Email', 'Phone']).map(o => <option key={o}>{o}</option>)}</select> : <input type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : key === 'readyDate' ? 'date' : 'text'} {...register(key)} />}<small>{errors[key]?.message}</small></label>)}</div>
    </> : <div className="review"><span>STEP 05 / 05</span><h2>Review your request.</h2><p>Confirm your details before sending.</p><div className="review-grid">{Object.entries(getValues()).filter(([, v]) => v).map(([key, value]) => <div key={key}><small>{key.replace(/([A-Z])/g, ' $1')}</small><strong>{value}</strong></div>)}</div></div>}
    <ErrorNote message={error} />
    <div className="form-actions">{step > 0 && <button type="button" className="button button--outline" onClick={() => setStep(step - 1)}><ArrowLeft size={17} /> Back</button>}{step < 4 ? <button type="button" className="button button--primary" onClick={event => { event.preventDefault(); void next(); }}>Continue <ArrowRight size={17} /></button> : <button type="submit" className="button button--primary" disabled={isSubmitting}>{isSubmitting ? 'Sending…' : 'Submit request'} <ArrowRight size={17} /></button>}</div>
    <p className="form-note">Your request is sent securely to the GTN team and recorded for follow-up.</p>
  </form>;
}
