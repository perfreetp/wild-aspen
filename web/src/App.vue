<template>
  <router-view v-slot="{ Component }">
    <transition name="cp-view" mode="out-in">
      <component :is="Component" />
    </transition>
  </router-view>
</template>

<script setup>
</script>
