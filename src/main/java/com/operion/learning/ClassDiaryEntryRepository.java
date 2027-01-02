package com.operion.learning;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;

public interface ClassDiaryEntryRepository extends JpaRepository<ClassDiaryEntry, Long> {

	List<ClassDiaryEntry> findBySectionIdAndEntryDate(Long sectionId, LocalDate entryDate);

	Optional<ClassDiaryEntry> findBySectionIdAndSubjectIdAndEntryDate(Long sectionId, Long subjectId, LocalDate entryDate);
}
