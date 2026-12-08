"use client";
import React from 'react';
import EmployeeCardData from './EmployeeCardData';
import { EmployeeCardHeader } from './EmployeeCardHeader';

function EmployeeCard() {
    return (
        <div className='shadow-card rounded-[10px] bg-accent'>
            <EmployeeCardHeader />
            <EmployeeCardData />
        </div>
    );
}

export default EmployeeCard;
