import { Tee } from 'src/app/services/api/models/tee';

export class EventRepresentation {
  id?: number;
  eventName?: string;
  eventDesc?: string;
  eventDate?: string;
  eventStory?: string;
  status?: string;
  /** PGC Cup: REGULAR, PLAYOFF or PRACTICE. */
  eventType?: string;
  /** PGC Cup points multiplier: event points = (16 - rank) x this. */
  pointMultiple?: number;
  course?: any;
  season?: any;
  player?: any;
  teeList?: Array<Tee>;
  tournamentId?: number;
  tournamentName?: string;
}
