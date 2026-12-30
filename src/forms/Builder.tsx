import { useState } from 'preact/hooks'
import {
  AlignLeft,
  AtSign,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronsUpDown,
  CircleDot,
  Copy,
  GripVertical,
  Hash,
  ListChecks,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Type,
} from 'lucide-preact'
import { colors, hasOptions, types, type Field, type FormSpec, type Kind } from './model'
import { Modal } from './ui'

const icons = {
  text: Type,
  email: AtSign,
  textarea: AlignLeft,
  select: ChevronsUpDown,
  radio: CircleDot,
  checkbox: ListChecks,
  tel: Phone,
  number: Hash,
  date: CalendarDays,
}
const choices = ['Option 1', 'Option 2']
export function field(kind: Kind, label = '', required = false, options: string[] = []): Field {
  return {
    id: crypto.randomUUID(),
    kind,
    label,
    required,
    options: hasOptions(kind) && !options.length ? [...choices] : options,
  }
}
export function example(): FormSpec {
  return {
    title: 'Event registration',
    description: 'Reserve your spot at our upcoming event.',
    color: colors[0],
    cover: true,
    button: 'Register now',
    thanks: 'Thanks for registering!',
    fields: [
      field('text', 'Full name', true),
      field('email', 'Email address', true),
      field('select', 'Ticket type', true, ['General admission', 'VIP', 'Student']),
      field('textarea', 'Additional notes'),
    ],
  }
}
function FieldIcon({ kind }: { kind: Kind }) {
  const Icon = icons[kind]
  return (
    <span class={'field-icon ' + kind}>
      <Icon size={18} />
    </span>
  )
}
function Toggle({ checked, change, label }: { checked: boolean; change: () => void; label: string }) {
  return (
    <label class="row toggle">
      {label}
      <input type="checkbox" role="switch" checked={checked} onChange={change} />
    </label>
  )
}

export function Builder({ spec, edit }: { spec: FormSpec; edit: (patch: Partial<FormSpec>) => void }) {
  const [expanded, expand] = useState('')
  const [picker, pick] = useState(false)
  const [settings, showSettings] = useState(false)
  const [drag, setDrag] = useState('')
  const fields = spec.fields
  const patch = (id: string, update: Partial<Field>) =>
    edit({ fields: fields.map((f) => (f.id === id ? { ...f, ...update } : f)) })
  function move(from: number, to: number) {
    if (from < 0 || to < 0 || to >= fields.length || from === to) return
    const next = [...fields]
    next.splice(to, 0, next.splice(from, 1)[0])
    edit({ fields: next })
  }
  function add(f: Field, at = fields.length) {
    if (fields.length >= 24) return
    const next = [...fields]
    next.splice(at, 0, f)
    edit({ fields: next })
    expand(f.id)
    pick(false)
    setTimeout(() => document.getElementById('edit-' + f.id)?.focus(), 80)
  }
  return (
    <>
      <div class="heading-edit">
        <label class="row">
          <input
            class="title-input"
            aria-label="Form title"
            value={spec.title}
            maxLength={90}
            placeholder="Untitled form"
            onInput={(e) => edit({ title: e.currentTarget.value })}
          />
          <Pencil size={17} />
        </label>
        <textarea
          aria-label="Form description"
          rows={1}
          placeholder="Add a description"
          value={spec.description}
          maxLength={360}
          onInput={(e) => edit({ description: e.currentTarget.value })}
        />
      </div>
      <div class="spread field-heading">
        <h3>
          Form fields <span class="count">{fields.length}</span>
        </h3>
        <button class="soft" disabled={fields.length >= 24} onClick={() => pick(true)}>
          <Plus size={16} />
          Add field
        </button>
      </div>
      <div class="fields">
        {fields.map((f, i) => {
          const open = expanded === f.id
          const change = (p: Partial<Field>) => patch(f.id, p)
          return (
            <section
              class={'field-box' + (open ? ' editing' : '') + (drag === f.id ? ' dragging' : '')}
              key={f.id}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                move(
                  fields.findIndex((x) => x.id === drag),
                  i,
                )
                setDrag('')
              }}
            >
              <div class="row">
                <span
                  class="grip"
                  title="Drag to reorder"
                  draggable
                  onDragStart={(e) => {
                    setDrag(f.id)
                    e.dataTransfer?.setData('text/plain', f.id)
                  }}
                  onDragEnd={() => setDrag('')}
                >
                  <GripVertical size={17} />
                </span>
                <button class="field-summary" aria-expanded={open} onClick={() => expand(open ? '' : f.id)}>
                  <FieldIcon kind={f.kind} />
                  <b>
                    {f.label || 'Untitled question'}
                    {f.required && <span class="required"> *</span>}
                  </b>
                  <span class="subtype">{types[f.kind]}</span>
                  {open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
                </button>
              </div>
              {open && (
                <div class="field-details">
                  <div class="pair">
                    <label>
                      Label
                      <input
                        id={'edit-' + f.id}
                        maxLength={100}
                        placeholder="Enter a question"
                        value={f.label}
                        onInput={(e) => change({ label: e.currentTarget.value })}
                      />
                    </label>
                    <label>
                      Field type
                      <select
                        value={f.kind}
                        onChange={(e) => {
                          const kind = e.currentTarget.value as Kind
                          change({
                            kind,
                            options: hasOptions(kind) && !f.options.length ? [...choices] : f.options,
                          })
                        }}
                      >
                        {Object.entries(types).map(([kind, t]) => (
                          <option key={kind} value={kind}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  {hasOptions(f.kind) && (
                    <div class="options">
                      {f.options.map((o, j) => (
                        <div class="row" key={j}>
                          <input
                            aria-label={'Choice ' + (j + 1)}
                            maxLength={80}
                            value={o}
                            onInput={(e) =>
                              change({
                                options: f.options.map((v, k) => (k === j ? e.currentTarget.value : v)),
                              })
                            }
                          />
                          <button
                            class="icon-btn"
                            aria-label="Remove choice"
                            disabled={f.options.length < 3}
                            onClick={() => change({ options: f.options.filter((_, k) => j !== k) })}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                      <button
                        class="link"
                        disabled={f.options.length >= 20}
                        onClick={() => change({ options: [...f.options, ''] })}
                      >
                        <Plus size={15} />
                        Add choice
                      </button>
                    </div>
                  )}
                  <div class="spread tools">
                    <Toggle
                      label="Required"
                      checked={f.required}
                      change={() => change({ required: !f.required })}
                    />
                    <div class="row">
                      <button
                        class="icon-btn"
                        aria-label="Move up"
                        title="Move up"
                        disabled={i === 0}
                        onClick={() => move(i, i - 1)}
                      >
                        <ChevronUp size={17} />
                      </button>
                      <button
                        class="icon-btn"
                        aria-label="Move down"
                        title="Move down"
                        disabled={i === fields.length - 1}
                        onClick={() => move(i, i + 1)}
                      >
                        <ChevronDown size={17} />
                      </button>
                      <button
                        class="icon-btn"
                        aria-label="Duplicate field"
                        title="Duplicate"
                        disabled={fields.length >= 24}
                        onClick={() => add({ ...f, id: crypto.randomUUID() }, i + 1)}
                      >
                        <Copy size={16} />
                      </button>
                      <button
                        class="icon-btn danger"
                        aria-label="Delete field"
                        title="Delete"
                        onClick={() => edit({ fields: fields.filter((x) => x.id !== f.id) })}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )
        })}
      </div>
      {picker && (
        <Modal title="Add a field" close={() => pick(false)}>
          <div class="picker">
            {(Object.keys(types) as Kind[]).map((k) => (
              <button key={k} onClick={() => add(field(k))}>
                <FieldIcon kind={k} />
                {types[k]}
              </button>
            ))}
          </div>
        </Modal>
      )}
      <div class="appearance">
        <h3>Appearance</h3>
        <div class="spread style-row">
          <div class="row swatches">
            {colors.map((c, i) => (
              <button
                key={c}
                aria-label={['Blue', 'Purple', 'Pink', 'Orange', 'Green', 'Navy'][i]}
                aria-pressed={spec.color === c}
                style={{ background: c }}
                onClick={() => edit({ color: c })}
              >
                {spec.color === c && <Check size={15} strokeWidth={3} />}
              </button>
            ))}
          </div>
          <Toggle label="Cover" checked={spec.cover} change={() => edit({ cover: !spec.cover })} />
        </div>
      </div>
      <button class="settings-btn spread" aria-expanded={settings} onClick={() => showSettings(!settings)}>
        Submit button &amp; thank you message{' '}
        {settings ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
      </button>
      {settings && (
        <div class="stack">
          <label>
            Button label
            <input
              value={spec.button}
              maxLength={32}
              onInput={(e) => edit({ button: e.currentTarget.value })}
            />
          </label>
          <label>
            Thank you message
            <textarea
              rows={2}
              value={spec.thanks}
              maxLength={250}
              onInput={(e) => edit({ thanks: e.currentTarget.value })}
            />
          </label>
        </div>
      )}
    </>
  )
}
