'use client';

import React, { useMemo, useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { useAuth, Schedule as ScheduleType } from './AuthProvider';
import { collection, query, where, orderBy, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { 
  Calendar,
  Clock,
  MapPin,
  BookOpen,
  Users
} from 'lucide-react';

// Helper function to convert AM/PM to 24-hour format
const convertAMPMTo24Hour = (time: string): string => {
  // If already in 24-hour format, return as is
  if (!time.toUpperCase().includes('AM') && !time.toUpperCase().includes('PM')) {
    return time;
  }

  const timeParts = time.trim().match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!timeParts) return time;

  let hours = parseInt(timeParts[1]);
  const minutes = timeParts[2];
  const period = timeParts[3].toUpperCase();

  if (period === 'PM' && hours !== 12) {
    hours += 12;
  } else if (period === 'AM' && hours === 12) {
    hours = 0;
  }

  return `${hours.toString().padStart(2, '0')}:${minutes}`;
};

export function TeacherSchedule() {
  const { user, schedules, classrooms } = useAuth();

  // Local realtime schedules scoped to this teacher for instant updates
  const [realtimeSchedules, setRealtimeSchedules] = useState<ScheduleType[]>([]);

  useEffect(() => {
    if (!user?.id) {
      setRealtimeSchedules([]);
      return;
    }

    try {
      const schedRef = collection(db, 'schedules');
      const q = query(schedRef, where('teacher_id', '==', user.id), orderBy('day'));
      const unsub = onSnapshot(q, snap => {
        const data = snap.docs.map(doc => {
          const d = doc.data() as any;
          return {
            id: doc.id,
            ...d,
            teacherId: d.teacher_id ?? d.teacherId,
            classroomId: d.classroom_id ?? d.classroomId,
            startTime: d.start_time ?? d.startTime,
            endTime: d.end_time ?? d.endTime,
            subject: d.subject,
            day: d.day,
            isActive: d.is_active ?? d.isActive
          } as ScheduleType;
        });
        setRealtimeSchedules(data);
      }, err => console.warn('TeacherSchedule realtime listener error', err));

      return () => unsub();
    } catch (e) {
      console.warn('Failed to setup TeacherSchedule realtime listener', e);
      setRealtimeSchedules([]);
    }
  }, [user?.id]);

  // Use scoped realtime schedules if available, otherwise fall back to provider schedules
  const teacherSchedules = (realtimeSchedules.length > 0 ? realtimeSchedules : schedules.filter(schedule => (schedule.teacherId ?? schedule.teacher_id) === user?.id));

  // Group schedules by day
  const scheduleByDay = useMemo(() => {
    const dayOrder = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    const grouped = teacherSchedules.reduce((acc, schedule) => {
      if (!acc[schedule.day]) {
        acc[schedule.day] = [];
      }
      acc[schedule.day].push(schedule);
      return acc;
    }, {} as Record<string, typeof teacherSchedules>);

    // Sort schedules within each day by start time
    Object.keys(grouped).forEach(day => {
      grouped[day].sort((a, b) => {
        // Convert to 24-hour format for proper sorting
        const aTime24 = convertAMPMTo24Hour(a.start_time);
        const bTime24 = convertAMPMTo24Hour(b.start_time);
        return aTime24.localeCompare(bTime24);
      });
    });

    // Return ordered by day of week
    const orderedSchedule: Record<string, typeof teacherSchedules> = {};
    dayOrder.forEach(day => {
      if (grouped[day]) {
        orderedSchedule[day] = grouped[day];
      }
    });

    return orderedSchedule;
  }, [teacherSchedules]);

  // Calculate weekly stats
  const weeklyStats = useMemo(() => {
    const totalClasses = teacherSchedules.length;
    const uniqueSubjects = [...new Set(teacherSchedules.map(s => s.subject))].length;
    const uniqueClassrooms = [...new Set(teacherSchedules.map(s => s.classroom_id))].length;

    // Calculate total teaching hours per week
    const totalMinutes = teacherSchedules.reduce((total, schedule) => {
      // Convert AM/PM to 24-hour format for calculation
      const start24 = convertAMPMTo24Hour(schedule.start_time);
      const end24 = convertAMPMTo24Hour(schedule.end_time);
      const start = new Date(`2000-01-01T${start24}`);
      const end = new Date(`2000-01-01T${end24}`);
      return total + (end.getTime() - start.getTime()) / (1000 * 60);
    }, 0);

    const totalHours = Math.round(totalMinutes / 60 * 10) / 10;

    return {
      totalClasses,
      uniqueSubjects,
      uniqueClassrooms,
      totalHours
    };
  }, [teacherSchedules]);

  const formatTime = (time: string) => {
    // If already in AM/PM format, return as is
    if (time.toUpperCase().includes('AM') || time.toUpperCase().includes('PM')) {
      return time;
    }

    // Convert 24-hour format to AM/PM
    return new Date(`2000-01-01T${time}`).toLocaleTimeString([], {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true
    });
  };

  const getCurrentDay = () => {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return days[new Date().getDay()];
  };

  const isCurrentDay = (day: string) => {
    return day === getCurrentDay();
  };

  const isCurrentTime = (start_time: string, end_time: string) => {
    const now = new Date();
    // Convert AM/PM to 24-hour format for comparison
    const start24 = convertAMPMTo24Hour(start_time);
    const end24 = convertAMPMTo24Hour(end_time);
    const start = new Date(`2000-01-01T${start24}`);
    const end = new Date(`2000-01-01T${end24}`);
    const currentTime = new Date(`2000-01-01T${now.toTimeString().split(' ')[0]}`);

    return currentTime >= start && currentTime <= end;
  };

  return (
    <div className="space-y-6">
      {/* Weekly Statistics */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total Classes</p>
                <p className="text-2xl font-bold text-primary">{weeklyStats.totalClasses}</p>
              </div>
              <Calendar className="w-8 h-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Subjects</p>
                <p className="text-2xl font-bold text-primary">{weeklyStats.uniqueSubjects}</p>
              </div>
              <BookOpen className="w-8 h-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Classrooms</p>
                <p className="text-2xl font-bold text-primary">{weeklyStats.uniqueClassrooms}</p>
              </div>
              <MapPin className="w-8 h-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Weekly Hours</p>
                <p className="text-2xl font-bold text-primary">{weeklyStats.totalHours}h</p>
              </div>
              <Clock className="w-8 h-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Weekly Schedule */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="w-5 h-5" />
            Weekly Schedule
          </CardTitle>
          <CardDescription>
            Your teaching schedule for the week. Current day is highlighted.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {Object.keys(scheduleByDay).length === 0 ? (
            <div className="text-center text-muted-foreground py-12">
              <Calendar className="w-16 h-16 mx-auto mb-4 opacity-50" />
              <h3 className="text-lg font-medium mb-2">No Schedule Assigned</h3>
              <p>Your teaching schedule has not been set up yet.</p>
              <p className="text-sm mt-2">Contact administration for schedule assignment.</p>
            </div>
          ) : (
            <div className="space-y-6">
              {Object.entries(scheduleByDay).map(([day, daySchedules]) => (
                <div key={day} className={`border rounded-lg p-4 ${
                  isCurrentDay(day) ? 'border-primary bg-primary/5' : ''
                }`}>
                  <div className="flex items-center gap-2 mb-4">
                    <h3 className="text-lg font-semibold">{day}</h3>
                    {isCurrentDay(day) && (
                      <Badge variant="default" className="text-xs">
                        TODAY
                      </Badge>
                    )}
                  </div>
                  
                  <div className="space-y-3">
                    {daySchedules.map((schedule) => {
                      const classroom = classrooms.find(c => c.id === schedule.classroom_id);
                      const isActive = isCurrentDay(day) && isCurrentTime(schedule.start_time, schedule.end_time);
                      
                      return (
                        <div key={schedule.id} className={`border rounded-lg p-4 ${
                          isActive ? 'border-green-500 bg-green-50 dark:bg-green-950' : ''
                        }`}>
                          <div className="flex items-start justify-between">
                            <div className="space-y-2">
                              <div className="flex items-center gap-2">
                                <h4 className="font-semibold text-lg">{schedule.subject}</h4>
                                {isActive && (
                                  <Badge variant="default" className="bg-green-600 text-white">
                                    ACTIVE NOW
                                  </Badge>
                                )}
                              </div>
                              
                              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                                <div className="flex items-center gap-1">
                                  <Clock className="w-4 h-4" />
                                  <span>
                                    {formatTime(schedule.start_time)} - {formatTime(schedule.end_time)}
                                  </span>
                                </div>
                                
                                <div className="flex items-center gap-1">
                                  <MapPin className="w-4 h-4" />
                                  <span>{classroom?.name}</span>
                                </div>
                                
                                <div className="flex items-center gap-1">
                                  <Users className="w-4 h-4" />
                                  <span>{classroom?.capacity} capacity</span>
                                </div>
                              </div>
                              
                              <p className="text-sm text-muted-foreground">
                                {classroom?.location}
                              </p>
                            </div>
                            
                            <div className="text-right">
                              <Badge variant="outline">
                                {schedule.day}
                              </Badge>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Schedule Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BookOpen className="w-5 h-5" />
            Subject Summary
          </CardTitle>
          <CardDescription>
            Overview of subjects you're teaching
          </CardDescription>
        </CardHeader>
        <CardContent>
          {teacherSchedules.length === 0 ? (
            <div className="text-center text-muted-foreground py-8">
              <BookOpen className="w-12 h-12 mx-auto mb-4 opacity-50" />
              <p>No subjects assigned yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {[...new Set(teacherSchedules.map(s => s.subject))].map((subject) => {
                const subjectSchedules = teacherSchedules.filter(s => s.subject === subject);
                const totalHours = subjectSchedules.reduce((total, schedule) => {
                  // Convert AM/PM to 24-hour format for calculation
                  const start24 = convertAMPMTo24Hour(schedule.start_time);
                  const end24 = convertAMPMTo24Hour(schedule.end_time);
                  const start = new Date(`2000-01-01T${start24}`);
                  const end = new Date(`2000-01-01T${end24}`);
                  return total + (end.getTime() - start.getTime()) / (1000 * 60 * 60);
                }, 0);

                const classroomsList = [...new Set(subjectSchedules.map(s => {
                  const classroom = classrooms.find(c => c.id === s.classroom_id);
                  return classroom?.name;
                }))].filter(Boolean);

                const daysList = [...new Set(subjectSchedules.map(s => s.day))];

                return (
                  <div key={subject} className="border rounded-lg p-4">
                    <div className="flex items-start justify-between">
                      <div className="space-y-2">
                        <h4 className="font-semibold text-lg">{subject}</h4>
                        <div className="flex items-center gap-4 text-sm text-muted-foreground">
                          <span>{subjectSchedules.length} sessions/week</span>
                          <span>{Math.round(totalHours * 10) / 10} hours/week</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-muted-foreground">Days:</span>
                          {daysList.map((day) => (
                            <Badge key={day} variant="outline" className="text-xs">
                              {day.substring(0, 3)}
                            </Badge>
                          ))}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm text-muted-foreground">Rooms:</span>
                          {classroomsList.map((room) => (
                            <Badge key={room} variant="secondary" className="text-xs">
                              {room}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}