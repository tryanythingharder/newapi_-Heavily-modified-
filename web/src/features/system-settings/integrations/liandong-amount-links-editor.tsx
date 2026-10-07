/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { StaticDataTable } from '@/components/data-table/static/static-data-table'
import { StaticRowActions } from '@/components/data-table/static/static-row-actions'
import { Button } from '@/components/ui/button'

import { syncLiandongGoods } from '../api'
import {
  MAX_LIANDONG_AMOUNT_LINKS,
  normalizeAmountLinksJson,
  parseLiandongAmountLinks,
  type LiandongAmountLinkRow,
} from '../lib/liandong-settings'
import {
  LiandongAmountLinkDialog,
} from './liandong-amount-link-dialog'

type LiandongAmountLinksEditorProps = {
  value: string
  onChange: (value: string) => void
  shopConfigured: boolean
}

export function LiandongAmountLinksEditor({
  value,
  onChange,
  shopConfigured,
}: LiandongAmountLinksEditorProps) {
  const { t } = useTranslation()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editRow, setEditRow] = useState<LiandongAmountLinkRow | null>(null)
  const [syncing, setSyncing] = useState(false)

  const rows = useMemo(() => parseLiandongAmountLinks(value), [value])
  const sortedRows = useMemo(
    () => [...rows].sort((a, b) => a.amount - b.amount),
    [rows]
  )

  const persist = (next: LiandongAmountLinkRow[]) => {
    onChange(normalizeAmountLinksJson(next))
  }

  const handleSave = (row: LiandongAmountLinkRow) => {
    const next = rows.filter((item) => item.amount !== row.amount)
    next.push(row)
    persist(next)
  }

  const handleDelete = (row: LiandongAmountLinkRow) => {
    persist(rows.filter((item) => item.amount !== row.amount))
  }

  const handleAdd = () => {
    setEditRow(null)
    setDialogOpen(true)
  }

  const handleEdit = (row: LiandongAmountLinkRow) => {
    setEditRow(row)
    setDialogOpen(true)
  }

  const handleSync = async () => {
    setSyncing(true)
    try {
      const result = await syncLiandongGoods()
      if (result.success && result.data) {
        onChange(normalizeAmountLinksJson(result.data.links))
        toast.success(
          t('Synced {{count}} balance products from the shop.', {
            count: result.data.synced.length,
          })
        )
      } else {
        toast.error(result.message || t('Sync failed. Check the shop URL.'))
      }
    } catch {
      toast.error(t('Sync failed. Check the shop URL.'))
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap justify-end gap-2'>
        <Button
          type='button'
          variant='outline'
          disabled={!shopConfigured || syncing}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            void handleSync()
          }}
        >
          <RefreshCw className={syncing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
          {t('Sync from shop')}
        </Button>
        <Button
          type='button'
          variant='outline'
          disabled={rows.length >= MAX_LIANDONG_AMOUNT_LINKS}
          onClick={(e) => {
            e.preventDefault()
            e.stopPropagation()
            handleAdd()
          }}
        >
          <Plus className='h-4 w-4' />
          {t('Add amount link')}
        </Button>
      </div>

      {sortedRows.length === 0 ? (
        <div className='text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm'>
          {t(
            'No amount tiles yet. Add one for each fixed product in your shop.'
          )}
        </div>
      ) : (
        <div className='rounded-md border'>
          <StaticDataTable
            className='hidden rounded-none border-0 md:block'
            data={sortedRows}
            getRowKey={(row) => String(row.amount)}
            columns={[
              {
                id: 'amount',
                header: t('Amount'),
                cellClassName: 'font-medium font-mono',
                cell: (row) => row.amount,
              },
              {
                id: 'url',
                header: t('Product URL'),
                cell: (row) => (
                  <span className='block max-w-[360px] truncate text-sm'>
                    {row.url}
                  </span>
                ),
              },
              {
                id: 'actions',
                header: t('Actions'),
                className: 'text-right',
                cellClassName: 'text-right',
                cell: (row) => (
                  <StaticRowActions
                    editLabel={t('Edit')}
                    deleteLabel={t('Delete')}
                    menuLabel={t('Open menu')}
                    onEdit={() => handleEdit(row)}
                    onDelete={() => handleDelete(row)}
                  />
                ),
              },
            ]}
          />

          <div className='divide-y md:hidden'>
            {sortedRows.map((row) => (
              <div key={row.amount} className='flex items-start gap-2 p-4'>
                <div className='min-w-0 flex-1'>
                  <div className='font-mono font-medium'>{row.amount}</div>
                  <div className='text-muted-foreground mt-1 truncate text-xs'>
                    {row.url}
                  </div>
                </div>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    handleEdit(row)
                  }}
                >
                  <Pencil className='h-4 w-4' />
                </Button>
                <Button
                  type='button'
                  variant='ghost'
                  size='sm'
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    handleDelete(row)
                  }}
                >
                  <Trash2 className='h-4 w-4' />
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <LiandongAmountLinkDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSave={handleSave}
        editRow={editRow}
        existingAmounts={rows.map((row) => row.amount)}
      />
    </div>
  )
}
