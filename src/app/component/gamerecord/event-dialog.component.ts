import { Component, Inject, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MatDialogRef, MAT_DIALOG_DATA } from '@angular/material/dialog';
import { EventRepresentation } from 'src/app/services/api/models/event-representation';
import { CourseRepresentation } from 'src/app/services/api/models/course-representation';
import { SeasonRepresentation } from 'src/app/services/api/models/season-representation';
import { PlayerService } from 'src/app/services/player.service';
import { EVENT_TYPES, defaultMultiple } from 'src/app/shared/event-types';

@Component({
  selector: 'app-event-dialog',
  templateUrl: './event-dialog.component.html',
})
export class EventDialogComponent implements OnInit {
  form: FormGroup;
  courses: CourseRepresentation[] = [];
  seasons: SeasonRepresentation[] = [];
  isEdit: boolean;

  readonly statusOptions = ['INIT', 'NOTSTART', 'FINISHED', 'CLOSED'];
  readonly eventTypes = EVENT_TYPES;

  constructor(
    private fb: FormBuilder,
    private playerService: PlayerService,
    public dialogRef: MatDialogRef<EventDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: { event?: EventRepresentation }
  ) {
    this.isEdit = !!data.event?.id;
    const e = data.event;
    this.form = this.fb.group({
      eventName: [e?.eventName || '', Validators.required],
      eventDesc: [e?.eventDesc || ''],
      eventDate: [e?.eventDate ? new Date(e.eventDate) : null, Validators.required],
      status:    [e?.status || 'INIT', Validators.required],
      courseId:  [e?.course?.id || null],
      seasonId:  [e?.season?.id || null],
      eventType: [e?.eventType || 'REGULAR', Validators.required],
      pointMultiple: [e?.pointMultiple ?? defaultMultiple(e?.eventType), [Validators.required, Validators.min(0)]],
    });
    this.lockMultipleForPractice(this.form.value.eventType);
  }

  /** Choosing a type fills in its default multiplier; Practice is always 0 (no Cup points). */
  onTypeChange(type: string) {
    this.form.patchValue({ pointMultiple: defaultMultiple(type) });
    this.lockMultipleForPractice(type);
  }

  private lockMultipleForPractice(type: string) {
    const ctl = this.form.get('pointMultiple')!;
    if (type === 'PRACTICE') { ctl.setValue(0); ctl.disable(); } else { ctl.enable(); }
  }

  ngOnInit() {
    this.playerService.getCourses().subscribe(c => this.courses = c);
    this.playerService.getSeasons().subscribe(s => this.seasons = s);
  }

  courseLabel(c: CourseRepresentation): string {
    return `${c.clubName ?? ''} — ${c.courseName ?? ''}`.trim();
  }

  save() {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const result: EventRepresentation = {
      ...(this.isEdit ? { id: this.data.event!.id } : {}),
      eventName: v.eventName,
      eventDesc: v.eventDesc || undefined,
      eventDate: v.eventDate ? this.toISODate(v.eventDate) : undefined,
      status:    v.status,
      course:    v.courseId ? { id: v.courseId } : undefined,
      season:    v.seasonId ? { id: v.seasonId } : undefined,
      eventType: v.eventType,
      pointMultiple: Number(v.pointMultiple),
    };
    this.dialogRef.close(result);
  }

  cancel() {
    this.dialogRef.close();
  }

  private toISODate(d: Date | string): string {
    if (typeof d === 'string') return d;
    return d.toISOString().split('T')[0];
  }
}
