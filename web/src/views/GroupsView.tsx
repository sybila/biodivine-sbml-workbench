/**
 * The groups package view (task C8; workbench spec section 8 F-PKG, groups item: "groups with
 * kind and members (member links resolved to clickable references)").
 *
 * The data is the `read.groups` structural walk (decision D39; `lib/groupsWalk.ts`): every group
 * with its `groups:kind` (the enum verbatim — an unknown kind is shown raw, never dropped) and
 * its members, each member's `idRef`/`metaIdRef` RESOLVED worker-side against the object index.
 * A resolved member is a clickable link to its object route (`#/object/<kind>/<id>`); a member
 * that resolves to a `groups:id`-carrying container (a `listOfMembers` — legal, but not an object
 * with a route) is shown resolved-but-unclickable; an unresolved member is shown raw with an
 * honest marker. The component tables carry the membership badges from the same walk
 * (`groupMemberships`).
 */

import { useEffect, useState } from 'react';
import styles from './packageViews.module.css';
import { useWorkbench } from '../state/store';
import type { GroupsGroupData, GroupsMemberData, GroupsResult } from '../protocol/messages';

function MemberCell({ member }: { member: GroupsMemberData }): React.ReactElement {
  const navigate = useWorkbench((state) => state.navigate);
  const refLabel =
    member.idRef !== null ? (
      <span className={styles.mono}>idRef {member.idRef}</span>
    ) : member.metaIdRef !== null ? (
      <span className={styles.mono}>metaIdRef {member.metaIdRef}</span>
    ) : (
      <span className={styles.empty}>no reference</span>
    );
  if (member.resolved === null) {
    return (
      <span
        data-testid="groups-member-unresolved"
        title="no object with this identifier in the document"
      >
        {refLabel} <span className={styles.malformed}>⚠ unresolved</span>
      </span>
    );
  }
  if (!member.resolved.clickable || member.resolved.kind === null) {
    return (
      <span
        data-testid="groups-member-list-ref"
        title="the reference resolves to a groups container (a listOfMembers with a groups:id), which has no object route"
      >
        {refLabel} <span className={styles.empty}>(resolves to a list)</span>
      </span>
    );
  }
  const resolved = member.resolved;
  return (
    <button
      type="button"
      className={`${styles.link} ${styles.linkButton}`}
      data-testid="groups-member-link"
      onClick={() =>
        navigate(
          resolved.id !== null
            ? { view: 'object', kind: resolved.kind ?? '', id: resolved.id }
            : resolved.path !== null
              ? { view: 'objectByPath', kind: resolved.kind ?? '', path: resolved.path }
              : { view: 'overview' },
        )
      }
    >
      {refLabel} <span className={styles.mono}>→ {resolved.kind}</span>
    </button>
  );
}

function GroupCard({ group }: { group: GroupsGroupData }): React.ReactElement {
  return (
    <div className={styles.section} data-testid="groups-group" data-group={group.id ?? ''}>
      <h4 className={styles.sectionTitle}>
        <span className={styles.mono}>{group.id ?? '(no id)'}</span>
        {group.name !== null ? ` — ${group.name}` : ''}{' '}
        <span
          className={styles.badge}
          data-testid="groups-group-kind"
          title="the group's groups:kind, verbatim"
        >
          {group.kind ?? 'no kind'}
        </span>
      </h4>
      {group.members.length === 0 ? (
        <p className={styles.empty}>This group has no members.</p>
      ) : (
        <table className={styles.table} data-testid="groups-members-table">
          <thead>
            <tr>
              <th>member</th>
              <th>reference</th>
            </tr>
          </thead>
          <tbody>
            {group.members.map((member) => (
              <tr key={member.path} data-testid="groups-member-row">
                <td className={styles.mono}>{member.id ?? member.name ?? '—'}</td>
                <td>
                  <MemberCell member={member} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function GroupsView(): React.ReactElement {
  const revision = useWorkbench((state) => state.document?.revision ?? null);
  const fetchGroups = useWorkbench((state) => state.fetchGroups);
  const [result, setResult] = useState<GroupsResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (revision === null) {
      setResult(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setResult(null);
    setError(null);
    void (async () => {
      try {
        const response = await fetchGroups();
        if (cancelled) {
          return;
        }
        if (!response.ok) {
          setError(response.error.message);
          return;
        }
        setResult(response.result);
      } catch {
        if (!cancelled) {
          setError('the groups content could not be read (worker incident)');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [revision, fetchGroups]);

  if (revision === null) {
    return (
      <div className={styles.view} data-testid="groups-view-empty">
        <p>Open a document to see its groups.</p>
      </div>
    );
  }
  if (error !== null) {
    return (
      <div className={styles.view} data-testid="groups-view-error">
        <p>The groups content could not be read: {error}</p>
      </div>
    );
  }
  if (result === null) {
    return (
      <div className={styles.view} data-testid="groups-view-loading">
        <p>Reading the groups…</p>
      </div>
    );
  }
  if (!result.present) {
    return (
      <div className={styles.view} data-testid="groups-view-absent">
        <h2 className={styles.title}>Groups</h2>
        <p className={styles.empty}>
          The document declares the groups package but its model carries no{' '}
          <span className={styles.mono}>listOfGroups</span> — there are no groups to show.
        </p>
      </div>
    );
  }

  const memberCount = result.groups.reduce((sum, group) => sum + group.members.length, 0);
  const unresolved = result.groups.reduce(
    (sum, group) => sum + group.members.filter((member) => member.resolved === null).length,
    0,
  );

  return (
    <div className={styles.view} data-testid="groups-view">
      <div className={styles.header}>
        <h2 className={styles.title}>Groups</h2>
        <p className={styles.countLine} data-testid="groups-counts">
          {result.groups.length} {result.groups.length === 1 ? 'group' : 'groups'} · {memberCount}{' '}
          {memberCount === 1 ? 'member' : 'members'}
          {unresolved > 0
            ? ` · ${unresolved} unresolved member reference${unresolved === 1 ? '' : 's'}`
            : ''}
        </p>
      </div>
      {result.groups.map((group) => (
        <GroupCard key={group.path} group={group} />
      ))}
    </div>
  );
}
