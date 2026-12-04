import { useAuth } from '../../../lib/auth'
import { DRIVE_STAGE_LABELS, type DriveStage, type Position } from '../../../lib/types'

const STAGE_PILL: Record<DriveStage, string> = {
  planned: 'pill-mute', scheduled: 'pill-info', ongoing: 'pill-warn', completed: 'pill-ok', cancelled: 'pill-bad',
}
export function StagePill({ stage }: { stage?: DriveStage }) {
  const s = stage ?? 'planned'
  return <span className={STAGE_PILL[s]}>{DRIVE_STAGE_LABELS[s]}</span>
}

export const campusLabel = (c: string[]) => (c.length ? c.join(', ') : 'All colleges')

/** Special admins edit any drive; approved admins only drives open to just their college (same rule as the database). */
export function useCanEditDrive() {
  const { staff, canEditPipeline } = useAuth()
  return (p: Position) => staff.super || (canEditPipeline && p.campuses.length === 1 && p.campuses[0] === staff.admin_campus)
}
