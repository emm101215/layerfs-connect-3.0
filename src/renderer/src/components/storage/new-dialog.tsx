// A new Store: a SQLite file in the home, or a PostgreSQL database that already exists. Secrets
// are never typed here: a PostgreSQL Store takes a reference that LayerFS resolves.
import { Database, HardDrive } from '@/components/icons'
import { useEffect, useState } from 'react'

import { Choice, FormSheet, TextField, TileChoice } from '@/components/storage/storage-dialogs'
import { host } from '@/host/client'
import { t, useI18n } from '@/i18n'
import type { StoreFamily } from '@shared/host-api'

const EMPTY = { name: '', url: '', password: '', sync: '' }

export function NewDialog({ open, onOpenChange, onChanged }: { open: boolean; onOpenChange: (open: boolean) => void; onChanged: () => void }) {
  useI18n()
  const [family, setFamily] = useState<StoreFamily>('sqlite')
  const [f, setF] = useState(EMPTY)
  useEffect(() => {
    if (!open) return
    setFamily('sqlite')
    setF(EMPTY)
  }, [open])
  const pg = family === 'postgresql'
  const set = (k: keyof typeof EMPTY) => (v: string) => setF((x) => ({ ...x, [k]: v }))
  const create = () => (pg
    ? host.connectPostgresql({ name: f.name, url: f.url, password: f.password, synchronousCommit: f.sync || undefined })
    : host.createStore(f.name))
  return (
    <FormSheet
      open={open}
      onClose={() => onOpenChange(false)}
      title={t('New Store')}
      action={t(pg ? 'Connect' : 'Create Store')}
      valid={!!f.name && (!pg || (!!f.url && !!f.password))}
      submit={() => create().then(onChanged)}
    >
      <TextField label={t('Name')} value={f.name} onChange={set('name')} placeholder={pg ? 'team' : 'work'} autoFocus />
      <TileChoice
        label={t('Kind of Store')}
        value={family}
        onChange={setFamily}
        options={[
          { value: 'sqlite', label: 'SQLite', icon: HardDrive },
          { value: 'postgresql', label: 'PostgreSQL', icon: Database },
        ]}
      />
      {pg && (
        <>
          <TextField label={t('URL, without the password')} value={f.url} onChange={set('url')} placeholder="postgresql://user@host:5432/db" mono />
          <TextField label={t('Password')} value={f.password} onChange={set('password')} placeholder="env:LAYERFS_TEAM" mono hint={t('A reference: file:/absolute/path (readable by you only) or env:LAYERFS_<NAME>.')} />
          <Choice label="synchronous_commit" value={f.sync} onChange={set('sync')} options={['off', 'local', 'remote_write', 'on', 'remote_apply'].map((v) => ({ value: v, label: v }))} hint={t('Left out: the database’s own setting.')} />
        </>
      )}
    </FormSheet>
  )
}
