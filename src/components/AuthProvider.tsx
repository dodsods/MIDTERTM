'use client';

import React, { createContext, useContext, useState, useEffect, useRef, ReactNode } from 'react';
import {
  User as FirebaseUser,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut as firebaseSignOut,
  onAuthStateChanged
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  limit,
  where,
  orderBy,
  onSnapshot,
  setDoc,
  Timestamp
} from 'firebase/firestore';
// Cloudinary will be used for profile picture uploads (client-side unsigned upload)
import { auth, db } from '../lib/firebase';
import { toast } from 'sonner';

export interface AppUser {
  id: string;
  email: string;
  role: 'admin' | 'teacher';
  name: string;
  department?: string;
  rfid_id?: string;
  profile_picture?: string;
  // camelCase aliases for compatibility
  rfidId?: string;
  is_active: boolean;
  isActive?: boolean;
  created_at: string;
  createdAt?: string;
  updated_at: string;
  updatedAt?: string;
}

export interface Teacher extends AppUser {
  firstName: string;
  lastName: string;
}

export type NewTeacherInput = {
  firstName: string;
  lastName: string;
  email: string;
  department: 'CBA' | 'CTE' | 'CECE';
  rfidId: string;
  isActive: boolean;
  password?: string | null;
};

export interface Classroom {
  id: string;
  name: string;
  location?: string;
  building?: string;
  floor?: string;
  capacity?: number;
  is_active: boolean;
  isActive?: boolean;
  created_at: string;
  updated_at: string;
}

export interface Schedule {
  id: string;
  teacher_id: string;
  classroom_id: string;
  day: string;
  start_time: string;
  end_time: string;
  subject?: string;
  is_active: boolean;
  // camelCase aliases
  teacherId?: string;
  classroomId?: string;
  startTime?: string;
  endTime?: string;
  created_at: string;
  updated_at: string;
}

export interface AttendanceRecord {
  id: string;
  teacher_id: string;
  classroom_id: string;
  date: string;
  tap_in_time?: string;
  tap_out_time?: string;
  schedule_id?: string;
  // camelCase aliases
  teacherId?: string;
  classroomId?: string;
  tapInTime?: string;
  tapOutTime?: string;
  status: 'present' | 'absent' | 'late';
  created_at: string;
  updated_at: string;
}

export interface Notification {
  id: string;
  user_id: string;
  title: string;
  message: string;
  type: string;
  is_read: boolean;
  // camelCase aliases / common shapes used elsewhere
  userId?: string;
  isRead?: boolean;
  recipientIds?: string[];
  readBy?: string[];
  sentAt?: string;
  created_at: string;
  updated_at: string;
}

export interface RFIDCard {
  id: string;
  card_id: string;
  owner_id?: string;
  owner_name?: string;
  status?: string;
  date_registered?: string;
  notes?: string;
}

export interface AttendanceLog {
  id: string;
  card_id: string;
  teacher_id?: string;
  teacher_name?: string;
  room_id?: string;
  timestamp?: string;
}

interface AuthContextType {
  user: AppUser | null;
  session: FirebaseUser | null;
  teachers: Teacher[];
  classrooms: Classroom[];
  schedules: Schedule[];
  rfidCards: RFIDCard[];
  rfidLogs: AttendanceLog[];
  attendanceRecords: AttendanceRecord[];
  notifications: Notification[];
  isLoading: boolean;
  adminExists: boolean;
  hasFirestoreConnection: boolean;
  fetchAttendanceRange: (startDate: string, endDate: string) => Promise<AttendanceRecord[]>;
  login: (email: string, password: string) => Promise<boolean>;
  logout: () => Promise<void>;
  registerAdmin: (email: string, password: string, name: string) => Promise<boolean>;
  addTeacher: (teacherData: NewTeacherInput) => Promise<string>;
  updateTeacher: (id: string, teacherData: Partial<Teacher>) => Promise<void>;
  deleteTeacher: (id: string) => Promise<void>;
  addClassroom: (classroomData: Omit<Classroom, 'id' | 'created_at' | 'updated_at'>) => Promise<void>;
  updateClassroom: (id: string, classroomData: Partial<Classroom>) => Promise<void>;
  deleteClassroom: (id: string) => Promise<void>;
  addSchedule: (scheduleData: Omit<Schedule, 'id' | 'created_at' | 'updated_at'>) => Promise<void>;
  updateSchedule: (id: string, scheduleData: Partial<Schedule>) => Promise<void>;
  deleteSchedule: (id: string) => Promise<void>;
  sendNotification: (notificationData: Omit<Notification, 'id' | 'created_at' | 'updated_at'>) => Promise<void>;
  deleteNotification: (id: string) => Promise<void>;
  systemSettings: any | null;
  saveSystemSettings: (settings: any) => Promise<void>;
  updateSystemSettings: (partial: any) => Promise<void>;
  tapIn: (rfidId: string, classroomId: string) => Promise<boolean>;
  tapOut: (rfidId: string) => Promise<boolean>;
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  refreshData: () => Promise<void>;
  uploadProfilePicture: (teacherId: string, file: File) => Promise<string>;
  testFirestoreConnection: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [session, setSession] = useState<FirebaseUser | null>(null);
  const [teachers, setTeachers] = useState<Teacher[]>([]);
  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [rfidCards, setRfidCards] = useState<RFIDCard[]>([]);
  const [rfidLogs, setRfidLogs] = useState<AttendanceLog[]>([]);
  const [systemSettings, setSystemSettings] = useState<any | null>(null);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [adminExists, setAdminExists] = useState(false);
  const [hasFirestoreConnection, setHasFirestoreConnection] = useState(false);
  const listenersRef = useRef<Array<() => void>>([]);

  const clearRealtimeListeners = () => {
    listenersRef.current.forEach(unsub => {
      try { unsub(); } catch (e) { /* ignore */ }
    });
    listenersRef.current = [];
  };

  const setupRealtimeListeners = () => {
    clearRealtimeListeners();

    try {
      const usersRef = collection(db, 'users');
      const usersQ = query(usersRef, where('role', '==', 'teacher'), where('is_active', '==', true));
      const usersUnsub = onSnapshot(usersQ, snapshot => {
        const teachersData = snapshot.docs.map(doc => {
          const data = doc.data() as any;
          const nameParts = (data.name || '').split(' ');
          return {
            ...data,
            id: doc.id,
            firstName: nameParts[0] || '',
            lastName: nameParts.slice(1).join(' ') || '',
            rfidId: data.rfid_id ?? data.rfidId,
            profile_picture: data.profile_picture ?? data.profilePicture ?? data.photoURL ?? undefined,
            isActive: data.is_active ?? data.isActive,
            createdAt: data.created_at ?? data.createdAt,
            updatedAt: data.updated_at ?? data.updatedAt
          } as Teacher;
        });
        setTeachers(teachersData);
      }, err => {
        console.warn('Realtime users listener error', err);
      });
      listenersRef.current.push(usersUnsub);

      const classroomsRef = collection(db, 'classrooms');
      const classroomsQ = query(classroomsRef, where('is_active', '==', true));
      const classUnsub = onSnapshot(classroomsQ, snapshot => {
        const classroomsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Classroom));
        setClassrooms(classroomsData);
      });
      listenersRef.current.push(classUnsub);

      const schedulesRef = collection(db, 'schedules');
      const schedulesQ = query(schedulesRef, where('is_active', '==', true));
      const schedUnsub = onSnapshot(schedulesQ, snapshot => {
        const schedulesData = snapshot.docs.map(doc => {
          const data = doc.data() as any;
          return {
            id: doc.id,
            ...data,
            teacherId: data.teacher_id ?? data.teacherId,
            classroomId: data.classroom_id ?? data.classroomId,
            startTime: data.start_time ?? data.startTime,
            endTime: data.end_time ?? data.endTime,
            isActive: data.is_active ?? data.isActive,
            createdAt: data.created_at ?? data.createdAt,
            updatedAt: data.updated_at ?? data.updatedAt
          } as Schedule;
        });
        setSchedules(schedulesData);
      });
      listenersRef.current.push(schedUnsub);

      // rfid_cards realtime
      try {
        const rfidRef = collection(db, 'rfid_cards');
        const rfidQ = query(rfidRef, orderBy('date_registered', 'desc'));
        const rfidUnsub = onSnapshot(rfidQ, snapshot => {
          const cardsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as RFIDCard));
          setRfidCards(cardsData);
        });
        listenersRef.current.push(rfidUnsub);
      } catch (e) {
        console.warn('rfid_cards listener failed', e);
      }

      // attendance_logs realtime (card scan history)
      try {
        const logsRef = collection(db, 'attendance_logs');
        const logsQ = query(logsRef, orderBy('timestamp', 'desc'));
        const logsUnsub = onSnapshot(logsQ, snapshot => {
          const logsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as AttendanceLog));
          setRfidLogs(logsData);
        });
        listenersRef.current.push(logsUnsub);
        // system settings realtime (single doc)
        try {
          const settingsDoc = doc(db, 'system_settings', 'global');
          const settingsUnsub = onSnapshot(settingsDoc, snapshot => {
            if (snapshot.exists()) setSystemSettings(snapshot.data());
            else setSystemSettings(null);
          }, err => {
            console.warn('system_settings listener error', err);
          });
          listenersRef.current.push(settingsUnsub);
        } catch (e) {
          console.warn('system_settings listener failed', e);
        }
      } catch (e) {
        console.warn('attendance_logs listener failed', e);
      }

  const attendanceRef = collection(db, 'attendance_records');
  // Limit realtime attendance to the last 30 days to keep analytics responsive
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const thirtyDaysAgoStr = thirtyDaysAgo.toISOString().split('T')[0];
  const attendanceQ = query(attendanceRef, where('date', '>=', thirtyDaysAgoStr));
      const attUnsub = onSnapshot(attendanceQ, snapshot => {
        const attendanceData = snapshot.docs.map(doc => {
          const data = doc.data() as any;
          return {
            id: doc.id,
            ...data,
            teacherId: data.teacher_id ?? data.teacherId,
            classroomId: data.classroom_id ?? data.classroomId,
            tapInTime: data.tap_in_time ?? data.tapInTime,
            tapOutTime: data.tap_out_time ?? data.tapOutTime,
            createdAt: data.created_at ?? data.createdAt,
            updatedAt: data.updated_at ?? data.updatedAt
          } as AttendanceRecord;
        });
        setAttendanceRecords(attendanceData);
      });
      listenersRef.current.push(attUnsub);

      const notificationsRef = collection(db, 'notifications');
      const notifQ = query(notificationsRef);
      const notifUnsub = onSnapshot(notifQ, snapshot => {
        const notificationsData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Notification));
        setNotifications(notificationsData);
      });
      listenersRef.current.push(notifUnsub);
    } catch (error) {
      console.warn('Failed to setup realtime listeners', error);
    }
  };

  useEffect(() => {
    const initializeAuth = async () => {
      try {
        console.log('🚀 Initializing Firebase auth system...');

        // Quick Firestore connectivity check (non-blocking)
        try {
          await getDocs(query(collection(db, 'users'), limit(1)));
          setHasFirestoreConnection(true);
        } catch (err) {
          console.warn('Firestore connectivity check failed:', err);
          setHasFirestoreConnection(false);
        }

        const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
          setSession(firebaseUser);

          if (firebaseUser) {
            await loadUserProfile(firebaseUser);
            // Use realtime listeners for app data when signed in
            setupRealtimeListeners();
            // Also perform an initial load (listeners will keep it fresh)
            await loadAppData();
          } else {
            setUser(null);
            clearRealtimeListeners();
            clearData();
          }

          setIsLoading(false);
        });

  await checkAdminExists();

        return () => unsubscribe();
      } catch (error) {
        console.error('Error initializing auth:', error);
        setIsLoading(false);
      }
    };

    initializeAuth();
  }, []);

  const loadUserProfile = async (firebaseUser: FirebaseUser) => {
    try {
      const userDoc = await getDoc(doc(db, 'users', firebaseUser.uid));

      if (userDoc.exists()) {
        const userData = userDoc.data() as AppUser;
        setUser({
          ...userData,
          id: firebaseUser.uid
        });
      }
    } catch (error) {
      console.error('Error loading user profile:', error);
    }
  };

  const checkAdminExists = async () => {
    try {
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('role', '==', 'admin'), where('is_active', '==', true));
      const snapshot = await getDocs(q);
      setAdminExists(!snapshot.empty);
    } catch (error) {
      console.error('Error checking admin existence:', error);
      setAdminExists(false);
    }
  };

  const loadAppData = async () => {
    try {
      console.log('Loading app data from Firebase...');

      const usersRef = collection(db, 'users');
      const teachersQuery = query(
        usersRef,
        where('role', '==', 'teacher'),
        where('is_active', '==', true)
      );
      const teachersSnapshot = await getDocs(teachersQuery);
      const teachersData = teachersSnapshot.docs.map(doc => {
        const data = doc.data() as any;
        const nameParts = (data.name || '').split(' ');
        return {
          ...data,
          id: doc.id,
          firstName: nameParts[0] || '',
          lastName: nameParts.slice(1).join(' ') || '',
          // aliases for compatibility
          rfidId: data.rfid_id ?? data.rfidId,
          profile_picture: data.profile_picture ?? data.profilePicture ?? data.photoURL ?? undefined,
          isActive: data.is_active ?? data.isActive,
          createdAt: data.created_at ?? data.createdAt,
          updatedAt: data.updated_at ?? data.updatedAt
        } as Teacher;
      });
      setTeachers(teachersData);

      const classroomsRef = collection(db, 'classrooms');
      const classroomsQuery = query(classroomsRef, where('is_active', '==', true));
      const classroomsSnapshot = await getDocs(classroomsQuery);
      const classroomsData = classroomsSnapshot.docs.map(doc => {
        const data = doc.data() as any;
        return {
          id: doc.id,
          ...data,
          isActive: data.is_active ?? data.isActive,
          createdAt: data.created_at ?? data.createdAt,
          updatedAt: data.updated_at ?? data.updatedAt
        } as Classroom;
      });
      setClassrooms(classroomsData);

      const schedulesRef = collection(db, 'schedules');
      const schedulesQuery = query(schedulesRef, where('is_active', '==', true));
      const schedulesSnapshot = await getDocs(schedulesQuery);
      const schedulesData = schedulesSnapshot.docs.map(doc => {
        const data = doc.data() as any;
        return {
          id: doc.id,
          ...data,
          teacherId: data.teacher_id ?? data.teacherId,
          classroomId: data.classroom_id ?? data.classroomId,
          startTime: data.start_time ?? data.startTime,
          endTime: data.end_time ?? data.endTime,
          isActive: data.is_active ?? data.isActive,
          createdAt: data.created_at ?? data.createdAt,
          updatedAt: data.updated_at ?? data.updatedAt
        } as Schedule;
      });
      setSchedules(schedulesData);

      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

      const attendanceRef = collection(db, 'attendance_records');
      const attendanceSnapshot = await getDocs(attendanceRef);
      const attendanceData = attendanceSnapshot.docs.map(doc => {
        const data = doc.data() as any;
        return {
          id: doc.id,
          ...data,
          teacherId: data.teacher_id ?? data.teacherId,
          classroomId: data.classroom_id ?? data.classroomId,
          tapInTime: data.tap_in_time ?? data.tapInTime,
          tapOutTime: data.tap_out_time ?? data.tapOutTime,
          createdAt: data.created_at ?? data.createdAt,
          updatedAt: data.updated_at ?? data.updatedAt
        } as AttendanceRecord;
      });
      setAttendanceRecords(attendanceData);

      const notificationsRef = collection(db, 'notifications');
      const notificationsSnapshot = await getDocs(notificationsRef);
      const notificationsData = notificationsSnapshot.docs.map(doc => {
        const data = doc.data() as any;
        return {
          id: doc.id,
          ...data,
          userId: data.user_id ?? data.userId,
          isRead: data.is_read ?? data.isRead,
          recipientIds: data.recipient_ids ?? data.recipientIds,
          readBy: data.read_by ?? data.readBy,
          sentAt: data.sent_at ?? data.sentAt,
          createdAt: data.created_at ?? data.createdAt,
          updatedAt: data.updated_at ?? data.updatedAt
        } as Notification;
      });
      setNotifications(notificationsData);

      console.log('App data loaded successfully');
    } catch (error: any) {
      console.error('Error loading app data:', error);
      toast.error('Failed to load data');
    }
  };

  const clearData = () => {
    setTeachers([]);
    setClassrooms([]);
    setSchedules([]);
    setAttendanceRecords([]);
    setNotifications([]);
  };

  // Grace period used across terminal and attendance logic (minutes)
  const SCHEDULE_GRACE_MINUTES = 15;

  // Parse a time string (24-hour 'HH:MM' or 'h:MM AM/PM') into minutes since midnight
  const parseTimeToMinutes = (timeStr?: string): number => {
    if (!timeStr) return NaN;
    const t = (timeStr || '').trim();
    // AM/PM format
    const ampmMatch = t.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
    if (ampmMatch) {
      let hrs = parseInt(ampmMatch[1], 10);
      const mins = parseInt(ampmMatch[2], 10);
      const period = ampmMatch[3].toUpperCase();
      if (period === 'PM' && hrs !== 12) hrs += 12;
      if (period === 'AM' && hrs === 12) hrs = 0;
      return hrs * 60 + mins;
    }

    // 24-hour format HH:MM
    const parts = t.split(':').map(p => parseInt(p, 10));
    if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) return NaN;
    return parts[0] * 60 + parts[1];
  };

  // Return true if the provided schedule's time window (start..end) with grace contains currentMinutes
  const scheduleContainsCurrentTime = (s: any, currentMinutes: number, grace: number = SCHEDULE_GRACE_MINUTES): boolean => {
    const rawStart = s.start_time ?? s.startTime;
    const rawEnd = s.end_time ?? s.endTime;
    const start = parseTimeToMinutes(rawStart);
    const end = parseTimeToMinutes(rawEnd);
    if (Number.isNaN(start) || Number.isNaN(end)) return false;
    const effectiveStart = start - grace;
    const effectiveEnd = end + grace;
    return currentMinutes >= effectiveStart && currentMinutes <= effectiveEnd;
  };

  const login = async (email: string, password: string): Promise<boolean> => {
    try {
      setIsLoading(true);
      await signInWithEmailAndPassword(auth, email, password);
      toast.success('Login successful');
      return true;
    } catch (error: any) {
      console.error('Login error:', error);
      toast.error(error.message || 'Login failed');
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async (): Promise<void> => {
    try {
      await firebaseSignOut(auth);
      setUser(null);
      clearData();
      toast.success('Logged out successfully');
    } catch (error) {
      console.error('Logout error:', error);
      toast.error('Logout failed');
    }
  };

  const registerAdmin = async (email: string, password: string, name: string): Promise<boolean> => {
    try {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        toast.error('Please enter a valid email address.');
        return false;
      }

      const userCredential = await createUserWithEmailAndPassword(auth, email, password);

      await setDoc(doc(db, 'users', userCredential.user.uid), {
        email,
        role: 'admin',
        name,
        is_active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await checkAdminExists();
      toast.success('Admin registered successfully');
      return true;
    } catch (error: any) {
      console.error('Registration error:', error);
      toast.error(error.message || 'Registration failed');
      return false;
    }
  };

  const addTeacher = async (teacherData: NewTeacherInput): Promise<string> => {
    try {
      const generated = `ndkc${Math.random().toString(36).substring(2, 8)}`;
      const tempPassword = teacherData.password && teacherData.password.length > 0 ? teacherData.password : generated;
      const fullName = `${teacherData.firstName} ${teacherData.lastName}`.trim();

      const userCredential = await createUserWithEmailAndPassword(auth, teacherData.email, tempPassword);

      // Create the teacher user document (do not set rfid_id here).
      // RFID cards are managed via the `rfid_cards` collection so that
      // card lifecycle (register/replace/reassign) is handled centrally.
      await setDoc(doc(db, 'users', userCredential.user.uid), {
        email: teacherData.email,
        role: 'teacher',
        name: fullName,
        department: teacherData.department,
        is_active: teacherData.isActive,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      // If an RFID ID was provided during teacher creation, create the
      // corresponding rfid_cards document and link it to the new teacher
      // so admins don't have to separately register the card.
      if (teacherData.rfidId && teacherData.rfidId.trim().length > 0) {
        try {
          await addDoc(collection(db, 'rfid_cards'), {
            card_id: teacherData.rfidId,
            owner_id: userCredential.user.uid,
            owner_name: fullName,
            status: 'Active',
            date_registered: new Date().toISOString(),
            notes: 'Auto-created during teacher registration'
          });
          // Also set the rfid_id on the user document so the admin UI shows it immediately.
          try {
            await updateDoc(doc(db, 'users', userCredential.user.uid), {
              rfid_id: teacherData.rfidId,
              updated_at: new Date().toISOString()
            } as any);

            // Update the local `teachers` state so the UI reflects the new teacher immediately.
            const newTeacherObj: Teacher = {
              id: userCredential.user.uid,
              email: teacherData.email,
              role: 'teacher',
              name: fullName,
              department: teacherData.department,
              rfid_id: teacherData.rfidId,
              rfidId: teacherData.rfidId,
              is_active: teacherData.isActive,
              isActive: teacherData.isActive,
              created_at: new Date().toISOString(),
              createdAt: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              updatedAt: new Date().toISOString()
            } as any;

            setTeachers(prev => [newTeacherObj, ...prev]);
          } catch (e) {
            console.warn('Failed to set rfid_id on user after card creation', e);
          }
        } catch (e) {
          console.warn('Failed to auto-create rfid_cards entry for new teacher', e);
        }
      }

      await loadAppData();
      toast.success(`Teacher added successfully. Temporary password: ${tempPassword}`);
      return tempPassword;
    } catch (error: any) {
      console.error('Error adding teacher:', error);
      toast.error(error.message || 'Failed to add teacher');
      throw error;
    }
  };

  const updateTeacher = async (id: string, teacherData: Partial<Teacher>): Promise<void> => {
    try {
      const teacherRef = doc(db, 'users', id);
      await updateDoc(teacherRef, {
        name: teacherData.name,
        department: teacherData.department,
        rfid_id: teacherData.rfid_id,
        is_active: teacherData.is_active,
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Teacher updated successfully');
    } catch (error: any) {
      console.error('Error updating teacher:', error);
      toast.error(error.message || 'Failed to update teacher');
      throw error;
    }
  };

  const deleteTeacher = async (id: string): Promise<void> => {
    try {
      const teacherRef = doc(db, 'users', id);
      await updateDoc(teacherRef, {
        is_active: false,
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Teacher deactivated successfully');
    } catch (error: any) {
      console.error('Error deleting teacher:', error);
      toast.error(error.message || 'Failed to delete teacher');
      throw error;
    }
  };

  const addClassroom = async (classroomData: Omit<Classroom, 'id' | 'created_at' | 'updated_at'>): Promise<void> => {
    try {
      await addDoc(collection(db, 'classrooms'), {
        ...classroomData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Classroom added successfully');
    } catch (error: any) {
      console.error('Error adding classroom:', error);
      toast.error(error.message || 'Failed to add classroom');
      throw error;
    }
  };

  const updateClassroom = async (id: string, classroomData: Partial<Classroom>): Promise<void> => {
    try {
      const classroomRef = doc(db, 'classrooms', id);
      await updateDoc(classroomRef, {
        ...classroomData,
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Classroom updated successfully');
    } catch (error: any) {
      console.error('Error updating classroom:', error);
      toast.error(error.message || 'Failed to update classroom');
      throw error;
    }
  };

  const deleteClassroom = async (id: string): Promise<void> => {
    try {
      const classroomRef = doc(db, 'classrooms', id);
      await updateDoc(classroomRef, {
        is_active: false,
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Classroom deactivated successfully');
    } catch (error: any) {
      console.error('Error deleting classroom:', error);
      toast.error(error.message || 'Failed to delete classroom');
      throw error;
    }
  };

  const addSchedule = async (scheduleData: Omit<Schedule, 'id' | 'created_at' | 'updated_at'>): Promise<void> => {
    try {
      await addDoc(collection(db, 'schedules'), {
        ...scheduleData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Schedule added successfully');
    } catch (error: any) {
      console.error('Error adding schedule:', error);
      toast.error(error.message || 'Failed to add schedule');
      throw error;
    }
  };

  const updateSchedule = async (id: string, scheduleData: Partial<Schedule>): Promise<void> => {
    try {
      const scheduleRef = doc(db, 'schedules', id);
      await updateDoc(scheduleRef, {
        ...scheduleData,
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Schedule updated successfully');
    } catch (error: any) {
      console.error('Error updating schedule:', error);
      toast.error(error.message || 'Failed to update schedule');
      throw error;
    }
  };

  const deleteSchedule = async (id: string): Promise<void> => {
    try {
      const scheduleRef = doc(db, 'schedules', id);
      await updateDoc(scheduleRef, {
        is_active: false,
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Schedule deactivated successfully');
    } catch (error: any) {
      console.error('Error deleting schedule:', error);
      toast.error(error.message || 'Failed to delete schedule');
      throw error;
    }
  };

  const sendNotification = async (notificationData: Omit<Notification, 'id' | 'created_at' | 'updated_at'>): Promise<void> => {
    try {
      await addDoc(collection(db, 'notifications'), {
        ...notificationData,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      });

      await loadAppData();
      toast.success('Notification sent successfully');
    } catch (error: any) {
      console.error('Error sending notification:', error);
      toast.error(error.message || 'Failed to send notification');
      throw error;
    }
  };

  const deleteNotification = async (id: string): Promise<void> => {
    try {
      await deleteDoc(doc(db, 'notifications', id));
      await loadAppData();
      toast.success('Notification deleted successfully');
    } catch (error) {
      console.error('Error deleting notification:', error);
      toast.error('Failed to delete notification');
      throw error;
    }
  };

  const saveSystemSettings = async (settings: any): Promise<void> => {
    try {
      await setDoc(doc(db, 'system_settings', 'global'), {
        ...settings,
        updated_at: new Date().toISOString()
      });
      setSystemSettings(settings);
      toast.success('System settings saved');
    } catch (error) {
      console.error('Error saving system settings', error);
      toast.error('Failed to save system settings');
      throw error;
    }
  };

  const updateSystemSettings = async (partial: any): Promise<void> => {
    try {
      const settingsRef = doc(db, 'system_settings', 'global');
      await updateDoc(settingsRef, { ...partial, updated_at: new Date().toISOString() } as any);
      // merge locally
      setSystemSettings(prev => ({ ...(prev || {}), ...partial }));
      toast.success('System settings updated');
    } catch (error) {
      console.error('Error updating system settings', error);
      toast.error('Failed to update system settings');
      throw error;
    }
  };

  const tapIn = async (rfidId: string, classroomId: string): Promise<boolean> => {
    try {
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('rfid_id', '==', rfidId));
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        toast.error('RFID not found');
        return false;
      }

      const teacherDoc = snapshot.docs[0];
      const today = new Date().toISOString().split('T')[0];

      // Determine the current schedule for this teacher in this classroom (if any)
      const now = new Date();
      const dayOfWeek = now.toLocaleDateString('en-US', { weekday: 'long' });
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      const teacherSchedules = schedules.filter(s => {
        const sTeacher = (s as any).teacher_id ?? s.teacherId;
        const sClassroom = (s as any).classroom_id ?? s.classroomId;
        const sDay = (s as any).day ?? s.day;
        const hasTime = (s as any).start_time || s.startTime;
        const isActive = s.is_active !== false && (s as any).isActive !== false;
        return sTeacher === teacherDoc.id && sClassroom === classroomId && sDay === dayOfWeek && hasTime && isActive;
      });

      let matchedScheduleId: string | undefined = undefined;
      for (const s of teacherSchedules) {
        if (scheduleContainsCurrentTime(s, currentMinutes, SCHEDULE_GRACE_MINUTES)) {
          matchedScheduleId = s.id;
          break;
        }
      }

      // Check for existing attendance for today and this schedule (if matched) to prevent duplicates
      const attendanceRef = collection(db, 'attendance_records');
      if (matchedScheduleId) {
        const qExisting = query(
          attendanceRef,
          where('teacher_id', '==', teacherDoc.id),
          where('date', '==', today),
          where('schedule_id', '==', matchedScheduleId)
        );
        const existSnap = await getDocs(qExisting);
        if (!existSnap.empty) {
          // Already tapped in for this schedule
          toast.info('Already tapped in for this class schedule');
          return false;
        }

        // Compute status based on schedule start + grace: present if tapped on or before start+grace, else late
        const matchedSchedule = teacherSchedules.find(s => s.id === matchedScheduleId) as any;
        let status: 'present' | 'late' = 'present';
        if (matchedSchedule) {
          const scheduleStart = parseTimeToMinutes(matchedSchedule.start_time ?? matchedSchedule.startTime);
          if (!Number.isNaN(scheduleStart)) {
            const startWithGrace = scheduleStart + SCHEDULE_GRACE_MINUTES;
            if (currentMinutes > startWithGrace) {
              status = 'late';
            }
          }
        }

        await addDoc(attendanceRef, {
          teacher_id: teacherDoc.id,
          classroom_id: classroomId,
          schedule_id: matchedScheduleId,
          date: today,
          tap_in_time: new Date().toISOString(),
          status,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
      } else {
        // No schedule matched for this classroom/time — refuse to create a generic attendance
        // to avoid recording attendance at the wrong classroom. If you want to allow
        // unscheduled tap-ins, we can add a configurable setting later.
        toast.error('Not scheduled for this classroom at this time. Tap-in refused.');
        return false;
      }

      await loadAppData();
      toast.success('Tap-in successful');
      return true;
    } catch (error) {
      console.error('Error during tap in:', error);
      toast.error('RFID tap-in failed');
      return false;
    }
  };

  const tapOut = async (rfidId: string): Promise<boolean> => {
    try {
      const usersRef = collection(db, 'users');
      const q = query(usersRef, where('rfid_id', '==', rfidId));
      const snapshot = await getDocs(q);

      if (snapshot.empty) {
        toast.error('RFID not found');
        return false;
      }

      const teacherDoc = snapshot.docs[0];
      const today = new Date().toISOString().split('T')[0];

      const attendanceRef = collection(db, 'attendance_records');

      // Attempt to find a schedule match for now so we can close the exact schedule attendance
      const now = new Date();
      const dayOfWeek = now.toLocaleDateString('en-US', { weekday: 'long' });
      const currentMinutes = now.getHours() * 60 + now.getMinutes();

      const teacherSchedules = schedules.filter(s => {
        const sTeacher = (s as any).teacher_id ?? s.teacherId;
        const sClassroom = (s as any).classroom_id ?? s.classroomId;
        const sDay = (s as any).day ?? s.day;
        const hasTime = (s as any).start_time || s.startTime;
        const isActive = s.is_active !== false && (s as any).isActive !== false;
        // keep schedule regardless of classroom here; we'll match by time
        return sTeacher === teacherDoc.id && sDay === dayOfWeek && hasTime && isActive;
      });

      let matchedScheduleId: string | undefined = undefined;
      for (const s of teacherSchedules) {
        if (scheduleContainsCurrentTime(s, currentMinutes, SCHEDULE_GRACE_MINUTES)) {
          matchedScheduleId = s.id;
          break;
        }
      }

      if (matchedScheduleId) {
        // Find the attendance record for today & this schedule that doesn't have a tap_out_time yet
        const qOpen = query(
          attendanceRef,
          where('teacher_id', '==', teacherDoc.id),
          where('date', '==', today),
          where('schedule_id', '==', matchedScheduleId),
          where('tap_out_time', '==', null)
        );
        const openSnap = await getDocs(qOpen);
        if (!openSnap.empty) {
          const rec = openSnap.docs[0];
          await updateDoc(doc(db, 'attendance_records', rec.id), {
            tap_out_time: new Date().toISOString(),
            updated_at: new Date().toISOString()
          });
        } else {
          // No open record for this schedule; try to find any open record for today and close it
          const qAnyOpen = query(
            attendanceRef,
            where('teacher_id', '==', teacherDoc.id),
            where('date', '==', today),
            where('tap_out_time', '==', null)
          );
          const anySnap = await getDocs(qAnyOpen);
          if (!anySnap.empty) {
            const rec = anySnap.docs[0];
            await updateDoc(doc(db, 'attendance_records', rec.id), {
              tap_out_time: new Date().toISOString(),
              updated_at: new Date().toISOString()
            });
          } else {
            // Nothing to close
            toast.info('No active session to tap out');
            return false;
          }
        }
      } else {
        // No matched schedule — find any open attendance record today and close it (prevents duplicates)
        const qAnyOpen = query(
          attendanceRef,
          where('teacher_id', '==', teacherDoc.id),
          where('date', '==', today),
          where('tap_out_time', '==', null)
        );
        const anySnap = await getDocs(qAnyOpen);
        if (!anySnap.empty) {
          const rec = anySnap.docs[0];
          await updateDoc(doc(db, 'attendance_records', rec.id), {
            tap_out_time: new Date().toISOString(),
            updated_at: new Date().toISOString()
          });
        } else {
          toast.info('No active session to tap out');
          return false;
        }
      }

      await loadAppData();
      toast.success('Tap-out successful');
      return true;
    } catch (error) {
      console.error('Error during tap out:', error);
      toast.error('RFID tap-out failed');
      return false;
    }
  };

  const markNotificationAsRead = async (notificationId: string): Promise<void> => {
    try {
      const notificationRef = doc(db, 'notifications', notificationId);
      await updateDoc(notificationRef, {
        is_read: true,
        updated_at: new Date().toISOString()
      });

      await loadAppData();
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  };

  const refreshData = async (): Promise<void> => {
    await loadAppData();
  };

  const testFirestoreConnection = async (): Promise<boolean> => {
    try {
      await getDocs(query(collection(db, 'users'), limit(1)));
      setHasFirestoreConnection(true);
      toast.success('Connected to Firestore');
      return true;
    } catch (error) {
      console.warn('Firestore connectivity test failed', error);
      setHasFirestoreConnection(false);
      toast.error('Failed to connect to Firestore');
      return false;
    }
  };

  const fetchAttendanceRange = async (startDate: string, endDate: string): Promise<AttendanceRecord[]> => {
    try {
      const attendanceRef = collection(db, 'attendance_records');
      const q = query(attendanceRef, where('date', '>=', startDate), where('date', '<=', endDate));
      const snap = await getDocs(q);
      const data = snap.docs.map(doc => {
        const d = doc.data() as any;
        return {
          id: doc.id,
          ...d,
          teacherId: d.teacher_id ?? d.teacherId,
          classroomId: d.classroom_id ?? d.classroomId,
          tapInTime: d.tap_in_time ?? d.tapInTime,
          tapOutTime: d.tap_out_time ?? d.tapOutTime,
          createdAt: d.created_at ?? d.createdAt,
          updatedAt: d.updated_at ?? d.updatedAt
        } as AttendanceRecord;
      });
      return data;
    } catch (error) {
      console.error('Error fetching attendance range', error);
      return [];
    }
  };

  const uploadProfilePicture = async (teacherId: string, file: File): Promise<string> => {
    try {
      // Use Cloudinary unsigned upload (client-side). Requires VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET
  // Read Vite env vars (import.meta.env) first, fall back to window globals if necessary
  // (window fallback is useful for quick manual testing in non-Vite environments)
  // eslint-disable-next-line @typescript-eslint/ban-ts-comment
  // @ts-ignore - import.meta.env types are provided by Vite but TS may warn in some environments
  const cloudName = (import.meta as any).env?.VITE_CLOUDINARY_CLOUD_NAME || (window as any)?.VITE_CLOUDINARY_CLOUD_NAME;
  // eslint-disable-next-line @typescript-eslint/ban-ts-comment
  // @ts-ignore
  const uploadPreset = (import.meta as any).env?.VITE_CLOUDINARY_UPLOAD_PRESET || (window as any)?.VITE_CLOUDINARY_UPLOAD_PRESET;

      if (!cloudName || !uploadPreset) {
        throw new Error('Cloudinary configuration missing. Set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET');
      }

      const url = `https://api.cloudinary.com/v1_1/${cloudName}/upload`;
      const form = new FormData();
      form.append('file', file);
      form.append('upload_preset', uploadPreset);
      form.append('folder', `profile_pictures/${teacherId}`);

      const res = await fetch(url, {
        method: 'POST',
        body: form
      });

      if (!res.ok) {
        const text = await res.text();
        console.error('Cloudinary upload failed', text);
        throw new Error('Cloudinary upload failed');
      }

      const data = await res.json();
      const secureUrl = data.secure_url || data.sec_url || data.url;

      if (!secureUrl) {
        console.error('Cloudinary upload returned no secure_url', data);
        throw new Error('Cloudinary upload returned no URL');
      }

      // store the URL on the user document
      await updateDoc(doc(db, 'users', teacherId), { profile_picture: secureUrl, updated_at: new Date().toISOString() } as any);
      await loadAppData();
      toast.success('Profile picture uploaded');
      return secureUrl as string;
    } catch (error) {
      console.error('Error uploading profile picture', error);
      toast.error('Failed to upload profile picture');
      throw error;
    }
  };

  const value: AuthContextType = {
    user,
    session,
    teachers,
    classrooms,
    schedules,
    rfidCards,
    rfidLogs,
    attendanceRecords,
    notifications,
    isLoading,
    adminExists,
    hasFirestoreConnection,
    login,
    logout,
    registerAdmin,
    addTeacher,
    updateTeacher,
    deleteTeacher,
    addClassroom,
    updateClassroom,
    deleteClassroom,
    addSchedule,
    updateSchedule,
    deleteSchedule,
    sendNotification,
  deleteNotification,
  systemSettings,
  saveSystemSettings,
  updateSystemSettings,
    tapIn,
    tapOut,
    markNotificationAsRead,
    refreshData,
    uploadProfilePicture,
    testFirestoreConnection,
    fetchAttendanceRange,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
