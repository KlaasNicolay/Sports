import { Link } from "react-router";
import { FOCUS_LABEL, phaseLabel } from "../../../shared/coach";
import { dayTitle, nextOpenDay, useCoach } from "../coach";
import { Icon } from "./ui";

/**
 * De Coach in het kort, bovenaan Train en Programma's: de eerstvolgende
 * training, of een uitnodiging om een programma te laten maken.
 */
export function CoachCard() {
  const { data: plan } = useCoach();
  // Nog aan het laden of mislukt: liever niets dan een kaart die verspringt.
  if (plan === undefined) return null;

  if (!plan) {
    return (
      <Link className="coach-card coach-card-invite" to="/coach">
        <span>
          <span className="kicker">Coach</span>
          <strong>Laat een programma voor je maken</strong>
          <small>Acht weken op maat, dat zich aanpast aan hoe het gaat</small>
        </span>
        <Icon name="spark" />
      </Link>
    );
  }

  if (plan.status === "done") {
    return (
      <Link className="coach-card" to="/coach">
        <span>
          <span className="kicker">Coach</span>
          <strong>Programma afgerond</strong>
          <small>Bekijk het resultaat of ga door met acht nieuwe weken</small>
        </span>
        <Icon name="trophy" />
      </Link>
    );
  }

  const day = nextOpenDay(plan);
  const done = plan.days.length - plan.days.filter((d) => !d.sessionId).length;
  return (
    <section className="coach-card">
      <Link to="/coach" className="coach-card-main">
        <span className="kicker">
          Coach · Week {plan.week} van {plan.weeks} · {phaseLabel(plan.week)}
        </span>
        {day ? (
          <>
            <strong>
              {dayTitle(day)} · {FOCUS_LABEL[day.focus]}
            </strong>
            <small>
              ± {day.minutes} min · {done} van {plan.days.length} gedaan
            </small>
          </>
        ) : (
          <>
            <strong>Week klaar</strong>
            <small>Sluit de week af; de Coach maakt de volgende</small>
          </>
        )}
        <ol className="coach-dots" aria-hidden="true">
          {plan.days.map((d) => (
            <li key={d.id} data-done={d.sessionId ? "" : undefined} />
          ))}
        </ol>
      </Link>
      {day ? (
        <Link className="btn btn-volt" to={`/train?start=${day.workoutId}`}>
          <Icon name="play" size={16} filled /> Start
        </Link>
      ) : (
        <Link className="btn btn-primary" to="/coach">
          Afsluiten
        </Link>
      )}
    </section>
  );
}
