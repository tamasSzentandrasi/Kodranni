/**
 * Persistence port (hexagonal). Application code depends on this interface.
 * SQLite (or memory) is an adapter behind it.
 */
import type {
  AuditEvent,
  CharacterRecord,
  CommunityRecord,
  MemberRecord,
  PublicSnapshot,
  RelationMap,
  RollRecord,
} from './types.js';
import type { DegradeProposal } from './degrade-proposal.js';
import type { TableState } from './table.js';

export interface CommunityStorePort {
  readonly path: string;
  close(): void;
  getCommunity(): CommunityRecord;
  putCommunity(c: CommunityRecord): void;
  listCharacters(): CharacterRecord[];
  getCharacterBySlug(slug: string): CharacterRecord | undefined;
  getCharacterById(id: string): CharacterRecord | undefined;
  putCharacter(c: CharacterRecord): void;
  deleteCharacter(slug: string): void;
  listMembers(): MemberRecord[];
  putMember(m: MemberRecord): void;
  appendEvent(event: Omit<AuditEvent, 'id' | 'ts'> & { id?: string; ts?: string }): AuditEvent;
  /** Audit rows, oldest first. `type` limits the list to one event name. */
  listEvents(type?: string): AuditEvent[];
  hasClientEvent(clientEventId: string): boolean;
  insertRoll(roll: RollRecord): void;
  getRoll(id: string): RollRecord | undefined;
  /** Rolls stored for one character, oldest first. */
  listRollsForCharacter(characterId: string): RollRecord[];
  /** Rolls opened for this Dying person, oldest first. */
  listRollsForPatient(patientSlug: string): RollRecord[];
  toPublicSnapshot(): PublicSnapshot;
  getRelationMap(): RelationMap | undefined;
  putRelationMap(map: RelationMap): void;
  /** Scene faces and the open Tide. Absent from toPublicSnapshot. */
  getTableState(): TableState;
  putTableState(state: TableState): void;
  /** Time-leap proposal for one person. Absent from toPublicSnapshot. `null` clears it. */
  getDegradeProposal(slug: string): DegradeProposal | undefined;
  putDegradeProposal(slug: string, proposal: DegradeProposal | null): void;
}
