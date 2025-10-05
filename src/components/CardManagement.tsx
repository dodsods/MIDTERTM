import React, { useState, useEffect } from 'react';
import { db } from '../lib/firebase';
import { collection, addDoc, getDocs, updateDoc, doc, query, orderBy, where } from 'firebase/firestore';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Label } from './ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Badge } from './ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from './ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from './ui/dialog';
import { toast } from 'sonner';
import { CreditCard, Plus, Ban, RefreshCw, History } from 'lucide-react';
import { useAuth, type RFIDCard, type AttendanceLog, type Teacher } from './AuthProvider';

// types imported from AuthProvider

export function CardManagement() {
  const { rfidCards, rfidLogs, teachers: ctxTeachers, refreshData } = useAuth();
  const [cards, setCards] = useState<RFIDCard[]>(rfidCards || []);
  const [teachers, setTeachers] = useState<Teacher[]>(ctxTeachers || []);
  const [logs, setLogs] = useState<AttendanceLog[]>(rfidLogs || []);
  const [loading, setLoading] = useState(false);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showLogsDialog, setShowLogsDialog] = useState(false);
  const [selectedCard, setSelectedCard] = useState<RFIDCard | null>(null);
  const [viewMode, setViewMode] = useState<'cards' | 'logs'>('cards');

  const [formData, setFormData] = useState({
    card_id: '',
    owner_id: '',
    owner_name: '',
    status: 'Active' as RFIDCard['status'],
    notes: ''
  });

  // Sync local state with context realtime values
  React.useEffect(() => {
    setCards(rfidCards || []);
  }, [rfidCards]);

  React.useEffect(() => {
    setTeachers(ctxTeachers || []);
  }, [ctxTeachers]);

  React.useEffect(() => {
    setLogs(rfidLogs || []);
  }, [rfidLogs]);

  const handleRegisterCard = async () => {
    if (!formData.card_id || !formData.owner_id || !formData.owner_name) {
      toast.error('Please fill in all required fields');
      return;
    }

    const existingCard = cards.find(c => c.card_id === formData.card_id);
    if (existingCard) {
      toast.error('This RFID card is already registered');
      return;
    }

    try {
      await addDoc(collection(db, 'rfid_cards'), {
        card_id: formData.card_id,
        owner_id: formData.owner_id,
        owner_name: formData.owner_name,
        status: formData.status,
        date_registered: new Date().toISOString(),
        notes: formData.notes
      });

      toast.success('RFID card registered successfully');
      setShowAddDialog(false);
      resetForm();
        await refreshData();
    } catch (error) {
      console.error('Error registering card:', error);
      toast.error('Failed to register card');
    }
  };

  const handleUpdateCardStatus = async (cardId: string, newStatus: RFIDCard['status']) => {
    try {
      await updateDoc(doc(db, 'rfid_cards', cardId), {
        status: newStatus
      });

      toast.success(`Card status updated to ${newStatus}`);
        await refreshData();
    } catch (error) {
      console.error('Error updating card:', error);
      toast.error('Failed to update card status');
    }
  };

  const handleReassignCard = async () => {
    if (!selectedCard || !formData.owner_id || !formData.owner_name) {
      toast.error('Please select a teacher');
      return;
    }

    try {
      // Before reassigning, clear any previous user that had this card_id
      const existingUserQuery = query(collection(db, 'users'), where('rfid_id', '==', selectedCard.card_id));
      const existingUserSnap = await getDocs(existingUserQuery);
      for (const uDoc of existingUserSnap.docs) {
        try {
          await updateDoc(doc(db, 'users', uDoc.id), {
            rfid_id: ''
          } as any);
        } catch (e) {
          console.warn('Failed to clear rfid_id for previous user', uDoc.id, e);
        }
      }

      await updateDoc(doc(db, 'rfid_cards', selectedCard.id), {
        owner_id: formData.owner_id,
        owner_name: formData.owner_name,
        status: 'Active'
      });

      // Update the new owner's user document to reference this card
      try {
        await updateDoc(doc(db, 'users', formData.owner_id), {
          rfid_id: selectedCard.card_id,
          updated_at: new Date().toISOString()
        } as any);
      } catch (e) {
        console.warn('Failed to set rfid_id on new owner', formData.owner_id, e);
      }

      toast.success('Card reassigned successfully');
      setSelectedCard(null);
      resetForm();
        await refreshData();
    } catch (error) {
      console.error('Error reassigning card:', error);
      toast.error('Failed to reassign card');
    }
  };

  const handleReplaceCard = async () => {
    if (!selectedCard || !formData.card_id) {
      toast.error('Please enter new card ID');
      return;
    }

    try {
      await updateDoc(doc(db, 'rfid_cards', selectedCard.id), {
        status: 'Inactive',
        notes: `Replaced with ${formData.card_id}`
      });

      await addDoc(collection(db, 'rfid_cards'), {
        card_id: formData.card_id,
        owner_id: selectedCard.owner_id,
        owner_name: selectedCard.owner_name,
        status: 'Active',
        date_registered: new Date().toISOString(),
        notes: `Replacement for ${selectedCard.card_id}`
      });

      // Update the teacher's profile to point to the new card ID
      if (selectedCard.owner_id) {
        try {
          await updateDoc(doc(db, 'users', selectedCard.owner_id), {
            rfid_id: formData.card_id,
            updated_at: new Date().toISOString()
          } as any);
        } catch (e) {
          console.warn('Failed to update user rfid_id after card replacement', selectedCard.owner_id, e);
        }
      }

      toast.success('Card replaced successfully');
      setSelectedCard(null);
      resetForm();
        await refreshData();
    } catch (error) {
      console.error('Error replacing card:', error);
      toast.error('Failed to replace card');
    }
  };

  const resetForm = () => {
    setFormData({
      card_id: '',
      owner_id: '',
      owner_name: '',
      status: 'Active',
      notes: ''
    });
  };

  const getStatusBadgeVariant = (status: RFIDCard['status']) => {
    switch (status) {
      case 'Active':
        return 'default';
      case 'Inactive':
        return 'secondary';
      case 'Lost':
      case 'Blocked':
        return 'destructive';
      default:
        return 'outline';
    }
  };

  const getCardLogs = (cardId: string) => {
    return logs.filter(log => log.card_id === cardId);
  };

  if (loading) {
    return <div className="p-6">Loading...</div>;
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-3xl font-bold">RFID Card Management</h1>
          <p className="text-muted-foreground">Register, assign, and manage RFID cards</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={viewMode === 'cards' ? 'default' : 'outline'}
            onClick={() => setViewMode('cards')}
          >
            <CreditCard className="w-4 h-4 mr-2" />
            Cards
          </Button>
          <Button
            variant={viewMode === 'logs' ? 'default' : 'outline'}
            onClick={() => setViewMode('logs')}
          >
            <History className="w-4 h-4 mr-2" />
            Attendance Logs
          </Button>
        </div>
      </div>

      {viewMode === 'cards' ? (
        <>
          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Total Cards</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{cards.length}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Active</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-green-600">
                  {cards.filter(c => c.status === 'Active').length}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Inactive</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-gray-600">
                  {cards.filter(c => c.status === 'Inactive').length}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium">Lost/Blocked</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-red-600">
                  {cards.filter(c => c.status === 'Lost' || c.status === 'Blocked').length}
                </div>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <div className="flex justify-between items-center">
                <div>
                  <CardTitle>Registered Cards</CardTitle>
                  <CardDescription>Manage all RFID cards in the system</CardDescription>
                </div>
                <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
                  <DialogTrigger asChild>
                    <Button onClick={() => { resetForm(); setSelectedCard(null); }}>
                      <Plus className="w-4 h-4 mr-2" />
                      Register New Card
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Register New RFID Card</DialogTitle>
                      <DialogDescription>
                        Enter the card details and assign it to a teacher
                      </DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                      <div className="space-y-2">
                        <Label htmlFor="card_id">RFID Card UID *</Label>
                        <Input
                          id="card_id"
                          placeholder="e.g., A1B2C3D4"
                          value={formData.card_id}
                          onChange={(e) => setFormData({ ...formData, card_id: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="teacher">Assign to Teacher *</Label>
                        <Select
                          value={formData.owner_id}
                          onValueChange={(value) => {
                            const teacher = teachers.find(t => t.id === value);
                            setFormData({
                              ...formData,
                              owner_id: value,
                              owner_name: teacher?.name || ''
                            });
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select teacher" />
                          </SelectTrigger>
                          <SelectContent>
                            {teachers.map(teacher => (
                              <SelectItem key={teacher.id} value={teacher.id}>
                                {teacher.name} - {teacher.email}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="notes">Notes (Optional)</Label>
                        <Input
                          id="notes"
                          placeholder="Additional information"
                          value={formData.notes}
                          onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                        />
                      </div>
                    </div>
                    <DialogFooter>
                      <Button variant="outline" onClick={() => setShowAddDialog(false)}>
                        Cancel
                      </Button>
                      <Button onClick={handleRegisterCard}>Register Card</Button>
                    </DialogFooter>
                  </DialogContent>
                </Dialog>
              </div>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Card ID</TableHead>
                    <TableHead>Assigned To</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Date Registered</TableHead>
                    <TableHead>Notes</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {cards.map((card) => (
                    <TableRow key={card.id}>
                      <TableCell className="font-mono font-semibold">{card.card_id}</TableCell>
                      <TableCell>{card.owner_name}</TableCell>
                      <TableCell>
                        <Badge variant={getStatusBadgeVariant(card.status)}>
                          {card.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {new Date(card.date_registered).toLocaleDateString()}
                      </TableCell>
                      <TableCell className="max-w-xs truncate">{card.notes || '-'}</TableCell>
                      <TableCell>
                        <div className="flex gap-2">
                          {card.status === 'Active' && (
                            <>
                              <Dialog>
                                <DialogTrigger asChild>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => {
                                      setSelectedCard(card);
                                      resetForm();
                                    }}
                                  >
                                    <RefreshCw className="w-4 h-4" />
                                  </Button>
                                </DialogTrigger>
                                <DialogContent>
                                  <DialogHeader>
                                    <DialogTitle>Reassign or Replace Card</DialogTitle>
                                    <DialogDescription>
                                      Change the card owner or replace with a new card
                                    </DialogDescription>
                                  </DialogHeader>
                                  <div className="space-y-4 py-4">
                                    <div className="space-y-2">
                                      <Label>Current Card: {card.card_id}</Label>
                                      <Label>Current Owner: {card.owner_name}</Label>
                                    </div>
                                    <div className="space-y-2">
                                      <Label htmlFor="new_teacher">Reassign to Different Teacher</Label>
                                      <Select
                                        value={formData.owner_id}
                                        onValueChange={(value) => {
                                          const teacher = teachers.find(t => t.id === value);
                                          setFormData({
                                            ...formData,
                                            owner_id: value,
                                            owner_name: teacher?.name || ''
                                          });
                                        }}
                                      >
                                        <SelectTrigger>
                                          <SelectValue placeholder="Select teacher" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          {teachers.map(teacher => (
                                            <SelectItem key={teacher.id} value={teacher.id}>
                                              {teacher.name}
                                            </SelectItem>
                                          ))}
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="space-y-2">
                                      <Label htmlFor="new_card_id">Or Replace with New Card ID</Label>
                                      <Input
                                        id="new_card_id"
                                        placeholder="New RFID Card UID"
                                        value={formData.card_id}
                                        onChange={(e) => setFormData({ ...formData, card_id: e.target.value })}
                                      />
                                    </div>
                                  </div>
                                  <DialogFooter>
                                    <Button
                                      variant="outline"
                                      onClick={() => {
                                        setSelectedCard(null);
                                        resetForm();
                                      }}
                                    >
                                      Cancel
                                    </Button>
                                    {formData.owner_id && (
                                      <Button onClick={handleReassignCard}>
                                        Reassign Card
                                      </Button>
                                    )}
                                    {formData.card_id && (
                                      <Button onClick={handleReplaceCard}>
                                        Replace Card
                                      </Button>
                                    )}
                                  </DialogFooter>
                                </DialogContent>
                              </Dialog>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleUpdateCardStatus(card.id, 'Lost')}
                              >
                                <Ban className="w-4 h-4" />
                              </Button>
                            </>
                          )}
                          {card.status !== 'Active' && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleUpdateCardStatus(card.id, 'Active')}
                            >
                              Activate
                            </Button>
                          )}
                          <Select
                            value={card.status}
                            onValueChange={(value: RFIDCard['status']) =>
                              handleUpdateCardStatus(card.id, value)
                            }
                          >
                            <SelectTrigger className="w-32">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="Active">Active</SelectItem>
                              <SelectItem value="Inactive">Inactive</SelectItem>
                              <SelectItem value="Lost">Lost</SelectItem>
                              <SelectItem value="Blocked">Blocked</SelectItem>
                            </SelectContent>
                          </Select>
                          <Dialog>
                            <DialogTrigger asChild>
                              <Button variant="outline" size="sm">
                                <History className="w-4 h-4" />
                              </Button>
                            </DialogTrigger>
                            <DialogContent className="max-w-3xl">
                              <DialogHeader>
                                <DialogTitle>Card Scan History</DialogTitle>
                                <DialogDescription>
                                  Attendance logs for card: {card.card_id}
                                </DialogDescription>
                              </DialogHeader>
                              <div className="max-h-96 overflow-y-auto">
                                <Table>
                                  <TableHeader>
                                    <TableRow>
                                      <TableHead>Teacher</TableHead>
                                      <TableHead>Room</TableHead>
                                      <TableHead>Timestamp</TableHead>
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {getCardLogs(card.card_id).map((log) => (
                                      <TableRow key={log.id}>
                                        <TableCell>{log.teacher_name}</TableCell>
                                        <TableCell>{log.room_id || 'N/A'}</TableCell>
                                        <TableCell>
                                          {new Date(log.timestamp).toLocaleString()}
                                        </TableCell>
                                      </TableRow>
                                    ))}
                                    {getCardLogs(card.card_id).length === 0 && (
                                      <TableRow>
                                        <TableCell colSpan={3} className="text-center text-muted-foreground">
                                          No scan history available
                                        </TableCell>
                                      </TableRow>
                                    )}
                                  </TableBody>
                                </Table>
                              </div>
                            </DialogContent>
                          </Dialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                  {cards.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground py-8">
                        No RFID cards registered yet
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Attendance Scan Logs</CardTitle>
            <CardDescription>Complete history of all RFID card scans</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Card ID</TableHead>
                  <TableHead>Teacher</TableHead>
                  <TableHead>Room</TableHead>
                  <TableHead>Timestamp</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="font-mono">{log.card_id}</TableCell>
                    <TableCell>{log.teacher_name}</TableCell>
                    <TableCell>{log.room_id || 'N/A'}</TableCell>
                    <TableCell>{new Date(log.timestamp).toLocaleString()}</TableCell>
                  </TableRow>
                ))}
                {logs.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                      No attendance logs available
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
