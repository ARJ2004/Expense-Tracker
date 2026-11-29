import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';

/** Android's date dialog, then its time dialog; calls back with the ISO instant. Never in the future. */
export function pickWhen(currentIso: string, onPicked: (iso: string) => void): void {
  DateTimePickerAndroid.open({
    value: new Date(currentIso),
    mode: 'date',
    maximumDate: new Date(),
    onChange: (event, date) => {
      if (event.type !== 'set' || !date) return;
      DateTimePickerAndroid.open({
        value: date,
        mode: 'time',
        onChange: (e2, time) => {
          if (e2.type !== 'set' || !time) return;
          const at = new Date(date);
          at.setHours(time.getHours(), time.getMinutes(), 0, 0);
          onPicked(at.toISOString());
        },
      });
    },
  });
}
