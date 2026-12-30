export const types = {
  text: 'Short text',
  email: 'Email',
  select: 'Dropdown',
  textarea: 'Long text',
  tel: 'Phone',
  radio: 'Single choice',
  checkbox: 'Checkboxes',
  date: 'Date',
  number: 'Number',
}
export type Kind = keyof typeof types
export const colors = ['#255bea', '#7741cd', '#be3069', '#bd4b12', '#007964', '#1b2941']
export const channels = ['sheets', 'discord', 'telegram', 'webhook'] as const
export type Profile = { id: string; name: string; email: string }
export type Session = {
  user: Profile | null
  clientId?: string | null
  nonce?: string
  hasLegacy?: boolean
}
export type Channel = (typeof channels)[number]
export type Settings = {
  sheets: { sheet: string; url: string; key: string }
  telegram: { token: string; chat: string }
  discord: { url: string }
  webhook: { url: string }
}
export type Changes = Partial<{ [K in Channel]: Settings[K] | null }>
export type Field = { id: string; kind: Kind; label: string; required: boolean; options: string[] }
export type FormSpec = {
  title: string
  description: string
  fields: Field[]
  color: string
  cover: boolean
  button: string
  thanks: string
}
export type Saved = {
  slug: string
  form: FormSpec
  open: boolean
  published: boolean
  channels: Channel[]
  count: number
}
export type PublicForm = Pick<Saved, 'form' | 'open' | 'channels'>
export type Entry = { label: string; value: string }
export type Delivery = Partial<Record<Channel, 'Pending' | 'Sent' | 'Failed'>>
export type Answer = { id: string; created: number; entries: Entry[]; deliveries: Delivery }

export function hasOptions(type: Kind) {
  return ['radio', 'checkbox', 'select'].includes(type)
}

export function maxLength(type: Kind) {
  return type === 'textarea' ? 1500 : 250
}

export function slugify(title: string) {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-|-$/g, '')
}

export class Invalid extends Error {}

export function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Invalid(message)
}

export function clean(value: unknown, max: number, name: string, optional = false) {
  check(
    typeof value === 'string' && (optional || value.trim()) && value.length <= max,
    'Check ' + name + '.',
  )
  return value.trim()
}

export function validateForm(input: FormSpec, draft = false): FormSpec {
  check(
    input && Array.isArray(input.fields) && (draft || input.fields.length > 0) && input.fields.length <= 24,
    'Add 1 to 24 fields.',
  )
  check(colors.includes(input.color), 'Choose a theme colour.')
  const seen = new Set<string>()
  const title = clean(input.title, 90, 'the title', draft)
  const description = clean(input.description, 360, 'the description', true)
  const fields = input.fields.map((f) => {
    check(
      f &&
        typeof f.kind === 'string' &&
        typeof f.id === 'string' &&
        Object.hasOwn(types, f.kind) &&
        /^[a-z0-9-]{1,48}$/.test(f.id) &&
        !seen.has(f.id),
      'Invalid field.',
    )
    seen.add(f.id)
    const label = clean(f.label, 100, 'the field label', draft)
    let options: string[] = []
    if (hasOptions(f.kind)) {
      check(
        Array.isArray(f.options) && f.options.length >= 2 && f.options.length <= 20,
        'Add 2 to 20 choices for ' + label + '.',
      )
      options = f.options.map((o) => clean(o, 80, 'the choices for ' + label, draft))
      check(draft || new Set(options).size === options.length, 'Choices must be unique for ' + label + '.')
    }
    return { id: f.id, kind: f.kind, label, required: f.required === true, options }
  })
  check(
    !/\b(passwords?|passcodes?|kata laluan|otp|cvv|credit card|one.time code|seed phrase|recovery phrase|pin number|nombor pin)\b/i.test(
      [title, description, ...fields.map((f) => f.label)].join(' '),
    ),
    'Forms cannot request credentials, passcodes or payment details.',
  )
  return {
    title,
    description,
    fields,
    color: input.color,
    cover: input.cover === true,
    button: clean(input.button, 32, 'button text', draft),
    thanks: clean(input.thanks, 250, 'the thank you message', draft),
  }
}

export function validateAnswers(spec: FormSpec, values: Record<string, unknown>): Entry[] {
  check(values && typeof values === 'object', 'Invalid answers.')
  const entries = spec.fields.map((f) => {
    const raw = values[f.id]
    const fail = 'Check the answer for ' + f.label + '.'
    let value: string
    if (f.kind === 'checkbox') {
      check(
        Array.isArray(raw) &&
          raw.length <= f.options.length &&
          raw.every((v) => f.options.includes(v)) &&
          new Set(raw).size === raw.length,
        fail,
      )
      value = raw.join(', ')
    } else {
      value = clean(raw ?? '', maxLength(f.kind), 'the answer for ' + f.label, !f.required)
      if (value) {
        if (hasOptions(f.kind)) check(f.options.includes(value), fail)
        if (f.kind === 'email') check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), fail)
        if (f.kind === 'date')
          check(
            /^\d{4}-\d{2}-\d{2}$/.test(value) &&
              !isNaN(Date.parse(value)) &&
              new Date(value).toISOString().slice(0, 10) === value,
            fail,
          )
        if (f.kind === 'number') check(Number.isFinite(Number(value)), fail)
      }
    }
    check(!f.required || value, fail)
    return { label: f.label, value }
  })
  check(JSON.stringify(entries).length <= 10000, 'Please shorten your answers.')
  return entries
}
