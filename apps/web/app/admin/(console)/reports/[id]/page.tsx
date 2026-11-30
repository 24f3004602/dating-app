import type { Metadata } from "next";
import Link from "next/link";

import { api } from "@/lib/api";
import { API_PUBLIC_URL } from "@/lib/config";
import { messageFor } from "@/lib/messages";
import { requireStaff } from "@/lib/session";

import { actOnAccount, actOnReport } from "../../actions";
import { ACCOUNT, CHECK_OUTCOMES, CHECK_TITLE, DONE, first, REASONS, STATUS, when } from "../../labels";

export const metadata: Metadata = { title: "Report" };

type Photo = { id: string; moderation_state: string; urls: { small: string; large: string } };
/** A still frame Live's nudity check kept (D167); the API sends them to admins only. */
type Frame = { position: number; urls: { small: string; large: string }; taken_at: string };
type Detail = {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  priority: number;
  created_at: string;
  reporter_id: string | null;
  evidence_text: string | null;
  message_removed: boolean;
  photo: Photo | null;
  photo_held: boolean;
  subject: {
    user_id: string;
    display_name: string | null;
    age: number;
    account_status: string;
    joined: string;
    bio: string | null;
    prompts: { key: string; text: string; answer: string }[];
    photos: Photo[];
    reports_on_subject: number;
  } | null;
  history: { id: string; action: string; note: string | null; created_at: string }[];
  call_started_at: string | null;
  call_seconds: number | null;
  /** live_check: made by Live's nudity check after a warning (D167). */
  source: string;
  frames: Frame[] | null;
  check_flags: { at: string; outcome: string; score: number; call_id: string }[];
  /** For the check's reports: how the device that sent the frames has fired (D167). */
  reporter_check_record: { flags: number; dismissed: number } | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export default async function ReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[]>>;
}) {
  const { staff, token } = await requireStaff();
  const { id } = await params;
  const query = await searchParams;
  const done = first(query.done);
  const error = first(query.error);
  const found = UUID.test(id) ? await api<Detail>(`/v1/admin/reports/${id}`, { token }) : null;
  if (!found?.ok) {
    return (
      <>
        <h1>Report</h1>
        <p className="notice error" role="alert">
          {messageFor(found?.code ?? "not_found")}
        </p>
        <Link href="/admin">Back to reports</Link>
      </>
    );
  }
  const r = found.data;
  const open = r.status === "open" || r.status === "in_review";
  const photoUrl = (p: Photo) => `${API_PUBLIC_URL}${p.urls.small}`;
  const check = r.source === "live_check";
  const frames = r.frames ?? [];

  return (
    <>
      <p>
        <Link href="/admin">Back to reports</Link>
      </p>
      <h1>{check ? CHECK_TITLE : (REASONS[r.reason] ?? r.reason)}</h1>
      {done ? (
        <p className="notice success" role="status">
          {DONE[done] ?? "Done."}
        </p>
      ) : null}
      {error ? (
        <p className="notice error" role="alert">
          {error === "note_required" ? "Account actions need a note saying why." : messageFor(error)}
        </p>
      ) : null}
      <p>
        <span className="badge">{STATUS[r.status] ?? r.status}</span> Received {when(r.created_at)}.{" "}
        {check ? "Made by Live's nudity check on the other person's device" : "Reporter"}:{" "}
        {r.reporter_id ? <code>{r.reporter_id.slice(0, 8)}</code> : "no longer linked"}.
      </p>
      {r.call_started_at ? (
        <p>
          From a Live call paired {when(r.call_started_at)}
          {r.call_seconds !== null ? `, which ran ${r.call_seconds} seconds once connected` : ""}.
        </p>
      ) : null}
      {check ? (
        <>
          <h2>What the check saw</h2>
          <p>
            The check fired again after warning this member, so Live is paused for them and their profile is shown to
            nobody new until you decide. <strong>Ban</strong> a confirmed case. <strong>Dismiss</strong> if the check
            was wrong: the hold ends and its warnings no longer count.
          </p>
          <p className="caption">
            Only admins see these frames, and opening this report was recorded. Compare them with the account&apos;s
            photos below before deciding: an altered app could send pictures that weren&apos;t from the call. They are
            deleted 30 days after you decide.
          </p>
          {r.reporter_check_record ? (
            <p className="caption">
              The device that sent them reported {r.reporter_check_record.flags}{" "}
              {r.reporter_check_record.flags === 1 ? "firing" : "firings"} in the last 90 days, and our team
              dismissed {r.reporter_check_record.dismissed} of its holds. Many dismissed holds can mean an app that
              was changed to send other pictures.
            </p>
          ) : null}
          {frames.length > 0 ? (
            <details>
              <summary>Show the {frames.length === 1 ? "frame" : `${frames.length} frames`}</summary>
              <ul className="photos frames" aria-label="Still frames from the call">
                {frames.map((f) => (
                  <li key={f.position}>
                    <a href={`${API_PUBLIC_URL}${f.urls.large}`}>
                      <img
                        src={`${API_PUBLIC_URL}${f.urls.small}`}
                        alt={`Still frame ${f.position} of ${frames.length}, ${when(f.taken_at)}`}
                        width={256}
                        height={192}
                        loading="lazy"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            <p>No frames are kept any more.</p>
          )}
        </>
      ) : null}
      {r.details ? (
        <>
          <h2>What the reporter wrote</h2>
          <p>{r.details}</p>
        </>
      ) : null}
      {r.evidence_text !== null ? (
        <>
          <h2>The reported message</h2>
          <blockquote className="secret">{r.evidence_text}</blockquote>
          {r.message_removed ? <p className="caption">Already removed from the conversation.</p> : null}
        </>
      ) : null}
      {r.photo ? (
        <>
          <h2>The reported photo</h2>
          <img src={photoUrl(r.photo)} alt="The reported photo" width={128} height={128} />
          {r.photo_held ? (
            <p className="caption">
              Hidden from members since this report, for the IT Rules&apos; two hours: <strong>Remove the photo</strong>{" "}
              rejects it, <strong>Dismiss</strong> gives it back.
            </p>
          ) : null}
        </>
      ) : null}

      <h2>The account</h2>
      {r.subject ? (
        <>
          <p>
            {r.subject.display_name ?? "No profile"}, {r.subject.age}. {ACCOUNT[r.subject.account_status] ?? r.subject.account_status}.
            Joined {r.subject.joined}. Reports about this account: {r.subject.reports_on_subject}.
          </p>
          {r.subject.bio ? <p>{r.subject.bio}</p> : null}
          {r.subject.prompts.map((p) => (
            <p key={p.key}>
              <strong>{p.text}</strong> {p.answer}
            </p>
          ))}
          <ul className="photos" aria-label="Their photos">
            {r.subject.photos.map((p, i) => (
              <li key={p.id}>
                <img src={photoUrl(p)} alt={`Photo ${i + 1} (${p.moderation_state})`} width={128} height={128} />
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p>The account has been deleted. The report stays for the record.</p>
      )}

      {r.check_flags.length > 0 ? (
        <>
          <h2>Live&apos;s nudity check on this account</h2>
          <p className="caption">Each time it fired in the last 90 days, newest first, with its score (0 to 1).</p>
          <ul>
            {r.check_flags.map((f) => (
              <li key={`${f.call_id}-${f.outcome}`}>
                {CHECK_OUTCOMES[f.outcome] ?? f.outcome} {when(f.at)}, score {f.score.toFixed(2)}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {r.history.length > 0 ? (
        <>
          <h2>Earlier actions on this account</h2>
          <ul>
            {r.history.map((h) => (
              <li key={h.id}>
                {DONE[h.action] ?? h.action} {when(h.created_at)}
                {h.note ? `: ${h.note}` : ""}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {open ? (
        <>
          <h2>Resolve this report</h2>
          <form action={actOnReport.bind(null, r.id)}>
            <div className="field">
              <label htmlFor="action">Action</label>
              <select id="action" name="action" defaultValue="dismiss">
                <option value="dismiss">
                  {check ? "Dismiss: the check was wrong (the hold ends)" : "Dismiss: no action needed"}
                </option>
                <option value="warn">Warn the account</option>
                {r.photo ? <option value="remove_photo">Remove the photo</option> : null}
                {r.evidence_text !== null ? <option value="remove_message">Remove the message</option> : null}
                <option value="suspend">Suspend the account</option>
                {staff.role === "admin" ? <option value="ban">Ban the account</option> : null}
              </select>
            </div>
            <div className="field">
              <label htmlFor="note">
                Note for other staff
                <span className="hint">Why, in a sentence. No personal details.</span>
              </label>
              <textarea id="note" name="note" maxLength={500} />
            </div>
            <button className="button" type="submit">
              Resolve
            </button>
          </form>
        </>
      ) : null}

      {r.subject && staff.role === "admin" && (r.subject.account_status === "suspended" || r.subject.account_status === "banned") ? (
        <>
          <h2>Reinstate the account</h2>
          <form action={actOnAccount.bind(null, r.subject.user_id, r.id)}>
            <input type="hidden" name="action" value="reinstate" />
            <div className="field">
              <label htmlFor="reinstate-note">Why</label>
              <textarea id="reinstate-note" name="note" maxLength={500} required />
            </div>
            <button className="button secondary" type="submit">
              Reinstate
            </button>
          </form>
        </>
      ) : null}
    </>
  );
}
