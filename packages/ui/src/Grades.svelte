<script lang="ts">
  import { pages, type Course } from '@darkspace/core';
  import ExternalLink from './ExternalLink.svelte';
  import FinalGrade from './FinalGrade.svelte';
  import GradeBook from './GradeBook.svelte';

  let { course }: { course: Course } = $props();
</script>

<section class="card" aria-label="Final grade"><FinalGrade {course} /></section>
<GradeBook {course} open />
<p class="note foot"><ExternalLink href={pages.grades(course.id)}>Open grades in Brightspace</ExternalLink></p>

<style>
  section {
    padding: 0.9rem 1.1rem;
    margin-bottom: 1.1rem;
  }
  .foot {
    margin-top: 1.1rem;
  }
</style>
