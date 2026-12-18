import { BeforeAfter, BlueprintReveal, ProcessTimeline, type BeforeAfterProps, type BlueprintRevealProps } from '../kit'

export type ProjectPlanProps = Pick<BlueprintRevealProps, 'paths' | 'viewBox' | 'labels' | 'label'>

/** The project's pool plan, drawn to scale from its length and width, drawing itself on scroll. */
export function ProjectPlan(props: ProjectPlanProps) {
  return (
    <div className="blueprint-grid-fine rounded-[28px] bg-navy p-6">
      <BlueprintReveal {...props} color="#66D4E8" />
    </div>
  )
}

export function ProjectBeforeAfter(props: Pick<BeforeAfterProps, 'before' | 'after'>) {
  return <BeforeAfter {...props} labels={{ before: 'Shell', after: 'Finished' }} accent="#66D4E8" aspectRatio="16 / 9" />
}

export interface ProjectStagesProps {
  steps: { title: string; image: string; alt: string }[]
}

/** That project's own build, stage by stage, with its photos (kit ProcessTimeline). */
export function ProjectStages({ steps }: ProjectStagesProps) {
  return (
    <ProcessTimeline
      accent="#0F6FB8"
      steps={steps.map((s) => ({
        title: s.title,
        media: <img src={s.image} alt={s.alt} loading="lazy" className="w-full rounded-2xl object-cover" />,
      }))}
    />
  )
}
