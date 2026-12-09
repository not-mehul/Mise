<script lang="ts">
  // "Plan it", or moving a meal: the weeks the plan reaches, a strip of days
  // each, with a dot for every meal already on a day.
  import { PLAN_WEEKS, dayDate, isoDay, planDays } from '../domain/plan';
  import type { Recipe } from '../domain/recipe';
  import { locale, t } from '../i18n/index.svelte';
  import { plan } from '../state/plan.svelte';
  import { ui } from '../state/ui.svelte';
  import Sheet from './ui/Sheet.svelte';

  interface Props {
    recipe: Recipe;
    servings?: number | null;
    /** Moving a planned meal: the day it is on now, and what to do with the new one. */
    from?: string;
    onpick?: (day: string) => void;
    onclose: () => void;
  }

  let { recipe, servings = null, from, onpick, onclose }: Props = $props();
  const days = planDays(new Date(), PLAN_WEEKS * 7);
  const today = isoDay(new Date());
  const weeks = Array.from({ length: PLAN_WEEKS }, (_, w) => days.slice(w * 7, w * 7 + 7));
  const short = (day: string) => dayDate(day).toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  /** "This week · December", "Next week · December", then "21 Dec – 27 Dec". */
  const weekName = (w: number, week: string[]) =>
    w === 0 ? `${t('plan.thisWeek')} · ${month(week[0]!)}` : w === 1 ? `${t('plan.nextWeekLabel')} · ${month(week[0]!)}` : `${short(week[0]!)} – ${short(week[6]!)}`;
  const label = (day: string) => dayDate(day).toLocaleDateString(locale(), { weekday: 'long', day: 'numeric', month: 'long' });
  const weekday = (day: string) => dayDate(day).toLocaleDateString(locale(), { weekday: 'short' });
  const month = (day: string) => dayDate(day).toLocaleDateString(locale(), { month: 'long' });

  async function pick(day: string) {
    if (onpick) {
      onpick(day);
      onclose();
      return;
    }
    const entry = await plan.add(recipe.id, day, servings);
    onclose();
    ui.notify(t('plan.added', { title: recipe.title, day: label(day) }), 'success', {
      label: t('action.undo'),
      run: () => void plan.remove([entry.id]),
    });
  }
</script>

<Sheet title={from ? t('plan.moveTo') : t('plan.pickDay')} {onclose}>
  <div class="weeks" id="planDays">
    {#each weeks as week, w (w)}
      <section aria-labelledby="pickWeek{w}">
        <h3 class="t-section-label" id="pickWeek{w}">{weekName(w, week)}</h3>
        <ul class="strip">
          {#each week as day (day)}
            {@const count = plan.list.filter((e) => e.date === day).length}
            <li>
              <button
                type="button"
                class="day"
                class:today={day === today}
                aria-current={day === from ? 'date' : undefined}
                onclick={() => pick(day)}
              >
                <!-- Read out in full; the tile shows the short form. -->
                <span class="visually-hidden">{day === today ? `${t('plan.today')}, ${label(day)}` : label(day)}{count ? `, ${t('plan.planned', { count })}` : ''}</span>
                <span class="weekday" aria-hidden="true">{weekday(day)}</span>
                <span class="date" aria-hidden="true">{dayDate(day).getDate()}</span>
                <span class="dots" aria-hidden="true">{#each [...Array(Math.min(count, 3)).keys()] as i (i)}<span class="dot"></span>{/each}</span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>
</Sheet>

<style>
  .weeks {
    display: grid;
    gap: var(--space-5);
  }
  h3 {
    margin: 0 0 var(--space-2);
  }
  .strip {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(2.75rem, 1fr));
    gap: var(--space-1);
  }
  .day {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 100%;
    min-height: 72px;
    padding: var(--space-2) 0;
    font: inherit;
    color: var(--text-strong);
    background: var(--chip-bg);
    border: 1px solid var(--border-soft);
    border-radius: var(--corner-md);
    cursor: pointer;
    transition: background-color var(--dur-hover);
  }
  .day:hover {
    background: var(--chip-bg-hover);
  }
  .day.today {
    border-color: var(--accent-amber);
  }
  .day[aria-current='date'] {
    background: rgba(var(--accent-amber-rgb), 0.16);
  }
  .weekday {
    font-family: var(--font-mono);
    font-size: 0.6875rem;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--text-dim);
  }
  .date {
    font-family: var(--font-serif);
    font-size: 1.375rem;
    line-height: 1.1;
    color: var(--text-heading);
  }
  .dots {
    display: flex;
    gap: 3px;
    min-height: 5px;
  }
  .dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--accent-amber);
  }
</style>
