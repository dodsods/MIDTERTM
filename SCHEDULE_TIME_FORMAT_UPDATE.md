# Schedule Time Format Update

## Summary
Updated the schedule management system to use manual time input with AM/PM format throughout the application.

## Input Interface

### Add Schedule Dialog
When adding a new schedule, users input times using:
- **Hour field**: Number input (1-12)
- **Minute field**: Number input (0-59)
- **Period selector**: Dropdown (AM/PM)
- **Live preview**: Shows formatted time as "H:MM AM/PM"

### Edit Schedule Dialog
When editing existing schedules:
- Existing times are automatically parsed and populated into the input fields
- Supports both AM/PM format (e.g., "7:30 AM") and 24-hour format (e.g., "07:30")
- Same three-field input interface as add dialog

## Changes Made

### 1. Manual Time Input (ScheduleManagement.tsx)
- **Previous**: Time picker with 24-hour format
- **Updated**: Three-field manual input (Hour, Minute, AM/PM)
- Hour: 1-12 range validation
- Minute: 0-59 range validation
- Real-time preview of formatted time

### 2. Time Format Helper Functions
Added helper functions across components to handle AM/PM format:

```typescript
formatTimeToAMPM(time: string): string
// Converts 24-hour format to AM/PM or returns AM/PM as-is

convertAMPMTo24Hour(time: string): string
// Converts AM/PM format to 24-hour for calculations and comparisons

buildTimeString(hour: string, minute: string, period: string): string
// Builds formatted time string from input fields

parseTimeString(timeStr: string): { hour, minute, period }
// Parses existing time strings back into input components
```

### 3. Database Storage
- All times stored directly in AM/PM format (e.g., "7:30 AM", "2:45 PM")
- No conversion needed when reading from database
- Times are validated before storage to ensure correct format

### 4. Conflict Analysis
- Enhanced conflict detection to work with both AM/PM and 24-hour formats
- Converts all times to 24-hour format for accurate comparison
- Validates overlapping schedules correctly with minute-level precision
- Supports any minute value (not limited to specific intervals)

### 5. RFID Terminal Updates (RfidTerminalFullscreen.tsx)
- Updated schedule validation to handle AM/PM format
- Grace period checks now work correctly with new time format
- Display times consistently in AM/PM format

### 6. Teacher Schedule View (TeacherSchedule.tsx)
- Schedule sorting now converts AM/PM to 24-hour for proper ordering
- Time calculations (duration, weekly hours) handle AM/PM format
- Current time detection works correctly with new format

## Database Storage Format

**IMPORTANT**: All schedule times are now stored in Supabase/Firestore in AM/PM format:
- Example start_time: `"7:30 AM"`
- Example end_time: `"9:00 AM"`
- Example with custom minutes: `"8:15 AM"`

This format allows the RFID terminal to:
1. Read schedules directly without conversion
2. Perform accurate conflict analysis
3. Display times in user-friendly format
4. Validate taps against scheduled times with minute-level precision
5. Support any minute value entered by users

## Time Input Examples

Users can enter any valid time using manual input:
- 7:00 AM, 7:15 AM, 7:30 AM, 7:45 AM
- 8:00 AM, 8:20 AM, 8:40 AM
- 12:00 PM, 12:30 PM
- 1:00 PM, 1:10 PM, 1:25 PM, 1:50 PM
- 5:00 PM, 5:45 PM
- Any combination of hour (1-12), minute (0-59), and period (AM/PM)

## Benefits

1. **Maximum Flexibility**: Manual input allows ANY minute value (not limited to intervals)
2. **Clear Time Display**: AM/PM format is universally understood
3. **Accurate Conflict Detection**: Precise overlap checking with minute-level granularity
4. **RFID Terminal Compatibility**: Direct reading of schedule times without conversion
5. **Consistent Format**: Single AM/PM format used throughout the application
6. **User-Friendly Input**: Separate fields for hour, minute, and period make data entry intuitive
7. **Real-Time Validation**: Immediate feedback on time format and validity
8. **Custom Scheduling**: Support for non-standard class durations (e.g., 45 minutes, 75 minutes)

## Migration Notes

Existing schedules in 24-hour format will be automatically handled by the conversion functions. The system supports both formats for backward compatibility, but all new schedules will be stored in AM/PM format.
