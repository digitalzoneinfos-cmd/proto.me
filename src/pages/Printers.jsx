import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../context/AuthContext.jsx'
import { api } from '../lib/api.js'
import { t, isRTL } from '../lib/i18n.jsx'
import { timeAgo } from '../lib/format.js'
import { Icon } from '../components/Icons.jsx'
import { Modal, Confirm, useToast, Loading, Empty } from '../components/ui.jsx'

export const LOW = 30
export const CRITICAL = 10
const uid = () => Math.random().toString(36).slice(2, 9)
const clamp = (v) => Math.max(0, Math.min(100, Math.round(v)))

const PRESET_COLORS = [
  { name: 'الحبر الأسود', code: 'BK', color: '#1b1b1f' },
  { name: 'الحبر السماوي', code: 'C', color: '#14a3e8' },
  { name: 'الحبر الأرجواني', code: 'M', color: '#d6247f' },
  { name: 'الحبر الأصفر', code: 'Y', color: '#f5c518' },
]
const SWATCHES = ['#1b1b1f', '#14a3e8', '#d6247f', '#f5c518', '#6b7280', '#7c3aed', '#16a34a', '#ea580c', '#0f766e', '#be123c']

export const inkState = (lv) => (lv <= CRITICAL ? 'critical' : lv <= LOW ? 'low' : 'ok')

/* ---------- قطرة حبر تمتلئ حسب النسبة ---------- */
function Drop({ color, level, size = 38 }) {
  const id = useRef('d' + uid()).current
  const h = 26 * (level / 100)
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className="ink-drop" aria-hidden="true">
      <defs><clipPath id={id}><path d="M16 3C16 3 6 14.5 6 20.5a10 10 0 0 0 20 0C26 14.5 16 3 16 3z" /></clipPath></defs>
      <path d="M16 3C16 3 6 14.5 6 20.5a10 10 0 0 0 20 0C26 14.5 16 3 16 3z" fill="var(--panel-2)" stroke="var(--muted)" strokeWidth="2.6" opacity=".35" />
      <path d="M16 3C16 3 6 14.5 6 20.5a10 10 0 0 0 20 0C26 14.5 16 3 16 3z" fill="none" stroke={color} strokeWidth="1.4" />
      <g clipPath={`url(#${id})`}>
        <rect x="0" y={30.5 - h} width="32" height={h + 2} fill={color} className="ink-drop-fill" />
        <path d={`M0 ${30.5 - h} q4 -2 8 0 t8 0 t8 0 t8 0 v3 H0z`} fill="rgba(255,255,255,.25)" className="ink-wave" />
      </g>
      <ellipse cx="12" cy="17" rx="1.6" ry="3" fill="rgba(255,255,255,.55)" />
    </svg>
  )
}

/* ---------- شريط قابل للسحب ---------- */
function LevelBar({ ink, editable, onChange, onCommit }) {
  const ref = useRef()
  const drag = useRef(false)
  const st = inkState(ink.level)
  const fromEvent = (e) => {
    const r = ref.current.getBoundingClientRect()
    const x = e.clientX
    const frac = isRTL() ? (r.right - x) / r.width : (x - r.left) / r.width
    return clamp(frac * 100)
  }
  const down = (e) => {
    if (!editable) return
    drag.current = true
    ref.current.setPointerCapture?.(e.pointerId)
    onChange(fromEvent(e))
  }
  const move = (e) => { if (drag.current) onChange(fromEvent(e)) }
  const up = () => { if (drag.current) { drag.current = false; onCommit() } }
  const key = (e) => {
    if (!editable) return
    const step = e.shiftKey ? 10 : 1
    const inc = { ArrowUp: step, ArrowDown: -step, PageUp: 10, PageDown: -10 }[e.key] ??
      (e.key === 'ArrowRight' ? (isRTL() ? -step : step) : e.key === 'ArrowLeft' ? (isRTL() ? step : -step) : null)
    if (e.key === 'Home') { onChange(0); onCommit(); e.preventDefault(); return }
    if (e.key === 'End') { onChange(100); onCommit(); e.preventDefault(); return }
    if (inc != null) { e.preventDefault(); onChange(clamp(ink.level + inc)) }
  }
  return (
    <div
      ref={ref}
      className={`ink-bar ${editable ? 'editable' : ''} ${st}`}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onKeyUp={(e) => editable && /Arrow|Page/.test(e.key) && onCommit()}
      onKeyDown={key}
      role="slider" tabIndex={editable ? 0 : -1}
      aria-label={ink.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={ink.level} aria-readonly={!editable}
    >
      <div className="ink-ticks">{[25, 50, 75].map((x) => <i key={x} style={{ insetInlineStart: `${x}%` }} />)}</div>
      <div className="ink-fill" style={{ width: `${ink.level}%`, '--c': ink.color }}>
        {editable && <span className="ink-knob" />}
      </div>
    </div>
  )
}

/* ---------- نموذج الطابعة ---------- */
function PrinterForm({ initial, onClose, onSaved }) {
  const [p, setP] = useState({ name: '', model: '', location: '', ...initial })
  const [preset, setPreset] = useState('cmyk')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setP((x) => ({ ...x, [k]: e.target.value }))
  const save = async () => {
    if (!p.name.trim()) return
    setBusy(true)
    try {
      const inks = p.id ? p.inks : preset === 'cmyk'
        ? PRESET_COLORS.map((c) => ({ id: uid(), name: c.name, code: c.code, color: c.color, level: 100 }))
        : preset === 'mono' ? [{ id: uid(), name: 'الحبر الأسود', code: 'BK', color: '#1b1b1f', level: 100 }] : []
      // أسماء الألوان الجاهزة تُحفظ بلغة الواجهة الحالية
      await onSaved({ ...p, name: p.name.trim(), inks: inks.map((i) => ({ ...i, name: t(i.name) })) })
      onClose()
    } finally { setBusy(false) }
  }
  return (
    <Modal title={p.id ? t('تعديل الطابعة') : t('طابعة جديدة')} onClose={onClose}
      footer={<><button className="btn primary" disabled={busy || !p.name.trim()} onClick={save}>{t('حفظ')}</button><button className="btn ghost" onClick={onClose}>{t('إلغاء')}</button></>}>
      <div className="form-grid">
        <div className="field full"><label>{t('اسم الطابعة')}</label><input className="input" autoFocus value={p.name} onChange={set('name')} placeholder={t('مثال: طابعة الألوان الرئيسية')} /></div>
        <div className="field"><label>{t('الطراز')}</label><input className="input" value={p.model || ''} onChange={set('model')} placeholder="Canon imageRUNNER C5850i" /></div>
        <div className="field"><label>{t('المكان')}</label><input className="input" value={p.location || ''} onChange={set('location')} placeholder={t('مثال: قسم الطباعة')} /></div>
        {!p.id && (
          <div className="field full">
            <label>{t('الألوان')}</label>
            <div className="preset-row">
              {[['cmyk', 'ألوان (CMYK)', ['#1b1b1f', '#14a3e8', '#d6247f', '#f5c518']], ['mono', 'أسود فقط', ['#1b1b1f']], ['custom', 'أضيفها بنفسي', []]].map(([k, l, cs]) => (
                <button type="button" key={k} className={`preset ${preset === k ? 'on' : ''}`} onClick={() => setPreset(k)}>
                  <span className="preset-dots">{cs.map((c) => <i key={c} style={{ background: c }} />)}{!cs.length && <Icon name="plus" size={14} />}</span>
                  {t(l)}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Modal>
  )
}

/* ---------- نموذج اللون ---------- */
function InkForm({ initial, onClose, onSave, onDelete }) {
  const [k, setK] = useState({ name: '', code: '', color: '#14a3e8', level: 100, ...initial })
  const set = (f) => (e) => setK((x) => ({ ...x, [f]: e.target.value }))
  const ok = k.name.trim()
  return (
    <Modal title={initial?.id ? t('تعديل اللون') : t('إضافة لون')} onClose={onClose}
      footer={<>
        <button className="btn primary" disabled={!ok} onClick={() => { onSave({ ...k, id: k.id || uid(), name: k.name.trim(), code: (k.code || '').trim(), level: clamp(Number(k.level) || 0) }); onClose() }}>{t('حفظ')}</button>
        <button className="btn ghost" onClick={onClose}>{t('إلغاء')}</button>
        {initial?.id && <button className="btn danger" style={{ marginInlineStart: 'auto' }} onClick={() => { onDelete(); onClose() }}><Icon name="trash" size={15} />{t('حذف')}</button>}
      </>}>
      <div className="ink-preview">
        <Drop color={k.color} level={Number(k.level) || 0} size={64} />
        <div><b>{k.name || t('اسم اللون')}</b>{k.code && <span className="tag">{k.code}</span>}<div className="num muted">{clamp(Number(k.level) || 0)}%</div></div>
      </div>
      <div className="form-grid">
        <div className="field"><label>{t('اسم اللون')}</label><input className="input" autoFocus value={k.name} onChange={set('name')} placeholder={t('مثال: الحبر السماوي')} /></div>
        <div className="field"><label>{t('الرمز / رقم الخرطوشة')}</label><input className="input ltr" value={k.code || ''} onChange={set('code')} placeholder="C-EXV 58 C" /></div>
        <div className="field full">
          <label>{t('اللون')}</label>
          <div className="swatches">
            {SWATCHES.map((c) => <button type="button" key={c} className={k.color === c ? 'on' : ''} style={{ background: c }} onClick={() => setK((x) => ({ ...x, color: c }))} aria-label={c} />)}
            <label className="swatch-custom" title={t('لون مخصص')}><input type="color" value={k.color} onChange={set('color')} /><Icon name="edit" size={13} /></label>
          </div>
        </div>
        <div className="field full"><label>{t('المستوى')} — <span className="num">{clamp(Number(k.level) || 0)}%</span></label>
          <input type="range" min="0" max="100" value={k.level} onChange={set('level')} style={{ accentColor: k.color }} />
        </div>
      </div>
    </Modal>
  )
}

/* ---------- بطاقة الطابعة ---------- */
function PrinterCard({ p, isAdmin, onUpdate, onEdit, onDelete, onRequest, index }) {
  const [inks, setInks] = useState(p.inks || [])
  const [inkEdit, setInkEdit] = useState(null)
  const timer = useRef()
  useEffect(() => setInks(p.inks || []), [p.inks])
  const commit = (next) => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => onUpdate({ ...p, inks: next }), 250)
  }
  const setLevel = (id, level) => setInks((xs) => xs.map((x) => (x.id === id ? { ...x, level } : x)))
  const low = inks.filter((i) => i.level <= LOW)

  return (
    <div className="printer rv-in" style={{ animationDelay: `${index * 0.06}s` }}>
      <div className="printer-head">
        <div className="printer-ico"><Icon name="printer" size={22} /></div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <h3>{p.name}</h3>
          <div className="muted printer-meta">{[p.model, p.location].filter(Boolean).join(' · ') || '—'}</div>
        </div>
        {low.length > 0
          ? <span className={`ink-badge ${low.some((i) => i.level <= CRITICAL) ? 'critical' : 'low'}`}><Icon name="bell" size={13} />{t('{n} منخفض', { n: low.length })}</span>
          : inks.length > 0 && <span className="ink-badge ok"><Icon name="check" size={13} />{t('جيد')}</span>}
        {isAdmin && (
          <div className="printer-acts">
            <button className="icon-btn" onClick={onEdit} aria-label={t('تعديل')}><Icon name="edit" size={16} /></button>
            <button className="icon-btn" style={{ color: 'var(--red)' }} onClick={onDelete} aria-label={t('حذف')}><Icon name="trash" size={16} /></button>
          </div>
        )}
      </div>

      <div className="ink-table">
        <div className="ink-thead"><span>{t('نوع الحبر')}</span><span>{t('المستوى')}</span></div>
        {inks.map((ink) => {
          const st = inkState(ink.level)
          return (
            <div className={`ink-row ${st}`} key={ink.id}>
              <button className="ink-name" onClick={() => isAdmin && setInkEdit(ink)} disabled={!isAdmin} title={isAdmin ? t('تعديل اللون') : undefined}>
                <Drop color={ink.color} level={ink.level} />
                <span><b>{ink.name}</b>{ink.code && <small className="num">{ink.code}</small>}</span>
              </button>
              <div className="ink-level">
                <LevelBar ink={ink} editable={isAdmin} onChange={(v) => setLevel(ink.id, v)} onCommit={() => commit(inks)} />
                <span className="ink-pct num">{ink.level}%</span>
              </div>
              {(isAdmin && (st !== 'ok' || ink.level < 100)) && (
                <div className="ink-quick">
                  {st !== 'ok' && <button className="chip warn" onClick={() => onRequest(ink)}><Icon name="box" size={13} />{t('طلب خرطوشة')}</button>}
                  <button className="chip" onClick={() => { const next = inks.map((x) => (x.id === ink.id ? { ...x, level: 100 } : x)); setInks(next); commit(next) }}><Icon name="refresh" size={13} />{t('خرطوشة جديدة 100%')}</button>
                </div>
              )}
            </div>
          )
        })}
        {!inks.length && <div className="muted" style={{ padding: '14px 4px', fontSize: 13 }}>{t('لا توجد ألوان بعد.')}</div>}
      </div>

      <div className="printer-foot">
        <span className="faint">{t('آخر تحديث')}: {timeAgo(p.updated_at || p.created_at)}</span>
        {isAdmin && <button className="btn sm" onClick={() => setInkEdit({})}><Icon name="plus" size={14} />{t('إضافة لون')}</button>}
      </div>

      {inkEdit && (
        <InkForm initial={inkEdit.id ? inkEdit : undefined} onClose={() => setInkEdit(null)}
          onSave={(k) => { const next = inkEdit.id ? inks.map((x) => (x.id === k.id ? k : x)) : [...inks, k]; setInks(next); onUpdate({ ...p, inks: next }) }}
          onDelete={() => { const next = inks.filter((x) => x.id !== inkEdit.id); setInks(next); onUpdate({ ...p, inks: next }) }} />
      )}
    </div>
  )
}

export default function Printers() {
  const { isAdmin } = useAuth()
  const [list, setList] = useState(null)
  const [edit, setEdit] = useState(null)
  const [del, setDel] = useState(null)
  const toast = useToast()
  const load = () => api.listPrinters().then(setList).catch(() => setList([]))
  useEffect(() => { load() }, [])
  const changed = () => window.dispatchEvent(new Event('notices-changed'))

  const update = async (p) => {
    try {
      const saved = await api.savePrinter(p)
      setList((xs) => xs.map((x) => (x.id === p.id ? { ...x, ...saved } : x)))
      changed()
    } catch (e) { toast(t('خطأ: ') + e.message) }
  }
  const request = async (p, ink) => {
    await api.saveNotice({ kind: 'supply', title: `${ink.name}${ink.code ? ` (${ink.code})` : ''} — ${p.name}`, quantity: '1', details: t('المستوى الحالي: {n}%', { n: ink.level }), priority: ink.level <= CRITICAL ? 'high' : 'normal', status: 'open' })
    changed()
    toast(t('أُضيف إلى طلبات المستلزمات ✔'))
  }

  const all = (list || []).flatMap((p) => p.inks || [])
  const lowCount = all.filter((i) => i.level <= LOW).length
  const avg = all.length ? Math.round(all.reduce((a, i) => a + i.level, 0) / all.length) : 0

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">{t('مستوى الحبر')}</h1>
          <div className="page-sub">{isAdmin ? t('اسحب الشريط لتحديث نسبة كل لون — يُحفظ تلقائياً.') : t('مستوى حبر طابعات المتجر.')}</div>
        </div>
        {isAdmin && <div className="head-actions"><button className="btn primary" onClick={() => setEdit({})}><Icon name="plus" size={16} />{t('طابعة جديدة')}</button></div>}
      </div>

      {list === null ? <Loading /> : !list.length ? (
        <div className="panel"><Empty icon="printer" title={t('لا توجد طابعات بعد')} text={isAdmin ? t('أضف أول طابعة لمتابعة مستوى الحبر.') : t('لم يُضف الأدمن أي طابعة بعد.')}
          action={isAdmin && <button className="btn primary" onClick={() => setEdit({})}><Icon name="plus" size={16} />{t('طابعة جديدة')}</button>} /></div>
      ) : (
        <>
          <div className="grid g-4">
            <div className="panel stat"><span className="k">{t('الطابعات')}</span><span className="v num">{list.length}</span></div>
            <div className="panel stat"><span className="k">{t('الألوان')}</span><span className="v num">{all.length}</span></div>
            <div className="panel stat"><span className="k">{t('متوسط المستوى')}</span><span className="v num">{avg}%</span></div>
            <div className={`panel stat ${lowCount ? 'warn' : ''}`}><span className="k">{t('ألوان منخفضة (≤ 30%)')}</span><span className="v num">{lowCount}</span></div>
          </div>
          <div className="printers">
            {list.map((p, i) => (
              <PrinterCard key={p.id} p={p} index={i} isAdmin={isAdmin} onUpdate={update} onEdit={() => setEdit(p)} onDelete={() => setDel(p)} onRequest={(ink) => request(p, ink)} />
            ))}
          </div>
        </>
      )}

      {edit && <PrinterForm initial={edit} onClose={() => setEdit(null)} onSaved={async (p) => { await api.savePrinter(p); await load(); changed(); toast(t('تم الحفظ ✔')) }} />}
      {del && <Confirm text={t('حذف الطابعة «{x}» وكل ألوانها؟', { x: del.name })} onClose={() => setDel(null)} onYes={async () => { await api.deletePrinter(del.id); await load(); changed() }} />}
    </>
  )
}
