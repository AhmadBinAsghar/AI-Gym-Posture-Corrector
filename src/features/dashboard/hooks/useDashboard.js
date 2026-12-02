import { useMemo, useState } from 'react';
import { showDialog } from '../../../components/AppDialog';
import { useDispatch, useSelector } from 'react-redux';
import { logout } from '../../../redux/slices/authSlice';
import { startWorkout } from '../../../redux/slices/exerciseSlice';
import { useNavigation } from '@react-navigation/native';
import { resetTo } from '../../../utils/navigationReset';
import { EXERCISES, CATEGORIES } from '../../../constants/exercises';

export const useDashboard = () => {
  const dispatch = useDispatch();
  const navigation = useNavigation();
  const user = useSelector((state) => state.auth.user);
  const allLogs = useSelector((state) => state.history.logs);
  // Only this account's workouts count towards its stats.
  const logs = useMemo(
    () => (allLogs || []).filter((log) => log.userId === user?.id),
    [allLogs, user?.id]
  );

  // Category filter above the exercise list ("All", "Legs", ...).
  const [category, setCategory] = useState('All');
  const exercises = useMemo(
    () => (category === 'All' ? EXERCISES : EXERCISES.filter((e) => e.category === category)),
    [category]
  );

  const totalWorkouts = logs.length;
  const averageAccuracy = useMemo(() => {
    if (totalWorkouts === 0) {
      return 0;
    }
    const sum = logs.reduce((acc, log) => acc + (log.accuracy || 0), 0);
    return Math.round(sum / totalWorkouts);
  }, [logs, totalWorkouts]);

  const handleSelectExercise = (exerciseName) => {
    dispatch(startWorkout(exerciseName));
    navigation.navigate('Camera');
  };

  const handleLogout = () => {
    showDialog(
      'Log Out',
      'Are you sure you want to end your current session?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          style: 'destructive',
          onPress: () => {
            dispatch(logout());
            resetTo(navigation, 'Login');
          },
        },
      ],
      { icon: '👋' }
    );
  };

  const handleViewHistory = () => {
    navigation.navigate('History');
  };

  return {
    user,
    logs,
    totalWorkouts,
    averageAccuracy,
    exercises,
    categories: CATEGORIES,
    category,
    setCategory,
    handleSelectExercise,
    handleLogout,
    handleViewHistory,
  };
};
