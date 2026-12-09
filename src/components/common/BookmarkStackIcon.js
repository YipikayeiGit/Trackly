import React from 'react';
import { MaterialIcons } from '@expo/vector-icons';

const BookmarkStackIcon = ({ size = 24, color = '#fff', style }) => {
  return (
    <MaterialIcons 
      name="bookmark-border" 
      size={size} 
      color={color} 
      style={style} 
    />
  );
};

export default BookmarkStackIcon;
